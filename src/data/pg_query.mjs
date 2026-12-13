import pkg from 'pg';
import { readFileSync } from 'node:fs';
const { Pool } = pkg;

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const [action, target, paramsJson] = process.argv.slice(2);
const params = paramsJson ? JSON.parse(paramsJson) : [];

try {
  let q = target;
  if (action === 'file') {
    const rawSql = readFileSync(target, 'utf8');
    q = rawSql
      .replace(/INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY')
      .replace(/\bDATETIME\b/gi, 'TIMESTAMP');
    await pool.query(q);
    console.log(JSON.stringify({ success: true }));
  } else {
    let i = 0;
    q = target.replace(/\?/g, () => `$${++i}`);
    if (action === 'exec') {
      await pool.query(q);
      console.log(JSON.stringify({ success: true }));
    } else if (action === 'get') {
      const res = await pool.query(q, params);
      console.log(JSON.stringify(res.rows[0] || null));
    } else if (action === 'all') {
      const res = await pool.query(q, params);
      console.log(JSON.stringify(res.rows));
    } else if (action === 'run') {
      let finalQ = q;
      if (/^\s*INSERT\b/i.test(q) && !/RETURNING/i.test(q)) {
        finalQ = q.replace(/;?\s*$/, ' RETURNING id;');
      }
      const res = await pool.query(finalQ, params);
      const lastInsertRowid = res.rows?.[0]?.id || res.rows?.[0]?.last_insert_rowid || 0;
      console.log(JSON.stringify({ lastInsertRowid, changes: res.rowCount }));
    }
  }
} catch (err) {
  console.error('PG ERROR:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
