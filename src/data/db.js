import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import pkg from 'pg';

const { Pool } = pkg;

const databaseUrl = process.env.DATABASE_URL || 'data/database.sqlite';
const isPostgres = databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://');

export function adaptSqlForPostgres(sql) {
  return sql
    .replace(/INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY')
    .replace(/\bDATETIME\b/gi, 'TIMESTAMP');
}

export function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export function normalizePgUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('channel_binding');
    if (parsed.searchParams.get('sslmode') === 'require') {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function loadMigrationFiles() {
  const migrationsDir = join(process.cwd(), 'migrations');
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((file) => ({
      file,
      sql: readFileSync(join(migrationsDir, file), 'utf8'),
    }));
}

let dbInstance;

if (isPostgres) {
  const pool = new Pool({
    connectionString: normalizePgUrl(databaseUrl),
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('database:', err.message);
  });

  dbInstance = {
    isPostgres: true,
    async migrate() {
      for (const { sql } of loadMigrationFiles()) {
        await pool.query(adaptSqlForPostgres(sql));
      }
    },
    async ping() {
      const res = await pool.query('SELECT 1 AS ok');
      return Number(res.rows[0]?.ok) === 1;
    },
    async exec(sql) {
      await pool.query(adaptSqlForPostgres(sql));
    },
    async get(sql, ...params) {
      const res = await pool.query(toPgPlaceholders(sql), params);
      return res.rows[0];
    },
    async all(sql, ...params) {
      const res = await pool.query(toPgPlaceholders(sql), params);
      return res.rows;
    },
    async run(sql, ...params) {
      let pgSql = toPgPlaceholders(sql);
      if (/^\s*INSERT\b/i.test(pgSql) && !/\bRETURNING\b/i.test(pgSql)) {
        pgSql = pgSql.replace(/;?\s*$/, ' RETURNING id');
      }
      const res = await pool.query(pgSql, params);
      return {
        lastInsertRowid: Number(res.rows[0]?.id ?? 0),
        changes: res.rowCount ?? 0,
      };
    },
    async close() {
      await pool.end();
    },
  };
} else {
  const dbPath = databaseUrl === ':memory:' ? ':memory:' : databaseUrl;
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');

  const runSqliteMigrations = () => {
    for (const { sql } of loadMigrationFiles()) {
      sqliteDb.exec(sql);
    }
  };
  runSqliteMigrations();

  dbInstance = {
    isPostgres: false,
    async migrate() {
      runSqliteMigrations();
    },
    async ping() {
      const row = sqliteDb.prepare('SELECT 1 AS ok').get();
      return Number(row?.ok) === 1;
    },
    async exec(sql) {
      sqliteDb.exec(sql);
    },
    async get(sql, ...params) {
      return sqliteDb.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      return sqliteDb.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const res = sqliteDb.prepare(sql).run(...params);
      return {
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
        changes: res.changes ?? 0,
      };
    },
    async close() {
      sqliteDb.close();
    },
  };
}

export default dbInstance;
