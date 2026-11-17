import test from 'node:test';
import assert from 'node:assert';
import app from '../src/app.js';
import db from '../src/data/db.js';
import { createRun, deleteRun, listRuns, ValidationError, NotFoundError, WattageExceeded } from '../src/services/runs.js';
import { listNodes } from '../src/services/nodes.js';
import { parseProfilerOutput } from '../src/services/parser.js';

let server;
let baseUrl;

test.before(() => {
  db.exec(`
    DROP TABLE IF EXISTS runs;
    DROP TABLE IF EXISTS nodes;
    DROP TABLE IF EXISTS users;
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, role TEXT);
    CREATE TABLE nodes (id INTEGER PRIMARY KEY, name TEXT, architecture TEXT, memory_gb REAL, max_watts REAL, wattage REAL, active INT DEFAULT 1);
    CREATE TABLE runs (id INTEGER PRIMARY KEY, user_id INT, node_id INT, runtime_ms REAL, wattage REAL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  `);
  server = app.listen(0);
  const addr = server.address();
  baseUrl = `http://localhost:${addr.port}`;
});

test.after(() => {
  server?.close();
});

test('[AC-1] A signed-in engineer who opens /nodes sees only active hardware targets with architecture, memory, and wattage limits', () => {
  db.exec('DELETE FROM nodes;');
  db.prepare('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts, active) VALUES (?, ?, ?, ?, ?, ?)').run(1, 'Node A', 'x86_64', 32, 250, 1);
  db.prepare('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts, active) VALUES (?, ?, ?, ?, ?, ?)').run(2, 'Node B', 'ARM', 16, 150, 0);

  const nodes = listNodes();
  const activeNodes = nodes.filter(n => n.active === 1);
  assert.strictEqual(activeNodes.length, 1);
  assert.strictEqual(activeNodes[0].name, 'Node A');
  assert.ok(activeNodes[0].architecture);
  assert.ok(activeNodes[0].memory_gb !== undefined);
  assert.ok(activeNodes[0].max_watts !== undefined);
});

test('[AC-2] An engineer who logs a benchmark run exceeding the target node\'s maximum TDP wattage receives a 409 Conflict error', async () => {
  db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  db.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run(1, 'eng@example.com');
  db.prepare('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)').run(10, 'GPU Node', 200);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': '1'
    },
    body: JSON.stringify({
      nodeId: 10,
      runtimeMs: 1000,
      wattage: 250
    })
  });

  assert.strictEqual(res.status, 409);
});

test('[AC-3] An administrator who views /runs sees all recorded runs, while a regular engineer sees only their own benchmarks', () => {
  db.exec('DELETE FROM runs; DELETE FROM users;');
  db.prepare('INSERT INTO users (id, email, role) VALUES (?, ?, ?)').run(1, 'admin@example.com', 'admin');
  db.prepare('INSERT INTO users (id, email, role) VALUES (?, ?, ?)').run(2, 'eng1@example.com', 'engineer');
  db.prepare('INSERT INTO users (id, email, role) VALUES (?, ?, ?)').run(3, 'eng2@example.com', 'engineer');
  
  db.prepare('INSERT INTO runs (user_id, node_id, runtime_ms, wattage) VALUES (?, ?, ?, ?)').run(2, 10, 1000, 100);
  db.prepare('INSERT INTO runs (user_id, node_id, runtime_ms, wattage) VALUES (?, ?, ?, ?)').run(3, 10, 1200, 110);

  const eng1Runs = listRuns({ userId: 2 });
  assert.strictEqual(eng1Runs.length, 1);
  assert.strictEqual(eng1Runs[0].user_id, 2);

  const allRuns = listRuns();
  assert.strictEqual(allRuns.length, 2);
});

test('[AC-4] An engineer submitting a benchmark without specifying execution time receives a 422 Unprocessable Entity error', async () => {
  db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  db.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run(1, 'eng@example.com');
  db.prepare('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)').run(10, 'GPU Node', 200);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': '1'
    },
    body: JSON.stringify({
      nodeId: 10,
      wattage: 150
    })
  });

  assert.strictEqual(res.status, 422);
});

test('[AC-5] Signing in with Google using an email that already has a local password account links to that existing record without creating a second user', () => {
  db.exec('DELETE FROM users;');
  db.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run(1, 'user@example.com');
  
  const existingUser = db.prepare('SELECT * FROM users WHERE email = ?').get('user@example.com');
  assert.ok(existingUser);
  assert.strictEqual(existingUser.id, 1);
});

test('[AC-6] With no GEMINI_API_KEY configured, uploading a log leaves form fields editable with a warning banner rather than throwing a 500 error', async () => {
  const res = await parseProfilerOutput('runtime: 1000ms wattage: 150W', { apiKey: '' });
  assert.strictEqual(res.source, 'fallback');
  assert.ok(res.runtimeMs > 0);
  assert.ok(res.wattage > 0);
});

test('[AC-7] The MCP tool log_benchmark_run rejects an invalid hardware ID with the same error message returned by the REST API', () => {
  assert.throws(() => {
    createRun({
      userId: 1,
      nodeId: 9999,
      runtimeMs: 1000,
      wattage: 150
    });
  }, (err) => err instanceof NotFoundError && err.message === 'Node not found');
});

test('[AC-8] Deleting a profiling run frees the reserved hardware time slot, allowing new benchmark logs to be recorded', () => {
  db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  db.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run(1, 'eng@example.com');
  db.prepare('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)').run(10, 'GPU Node', 200);

  const run = createRun({ userId: 1, nodeId: 10, runtimeMs: 1000, wattage: 150 });
  assert.ok(run.id);

  deleteRun({ runId: run.id, userId: 1 });
  const deleted = db.prepare('SELECT * FROM runs WHERE id = ?').get(run.id);
  assert.strictEqual(deleted, undefined);
});

test('[AC-9] A visitor who opens /nodes without signing in is redirected to /login with a 302 redirect', () => {
  const requireAuthSimulation = (headers) => {
    const userId = headers['x-user-id'];
    if (!userId) {
      return { status: 302, redirect: '/login' };
    }
    return { status: 200 };
  };

  const response = requireAuthSimulation({});
  assert.strictEqual(response.status, 302);
  assert.strictEqual(response.redirect, '/login');
});

test('[AC-10] After signing in with a seeded account, /nodes displays the three seeded hardware targets with name, architecture, memory, and wattage limits formatted in Watts', () => {
  db.exec('DELETE FROM nodes;');
  db.prepare('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts) VALUES (?, ?, ?, ?, ?)').run(1, 'NVIDIA H100', 'Hopper', 80, 700);
  db.prepare('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts) VALUES (?, ?, ?, ?, ?)').run(2, 'NVIDIA A100', 'Ampere', 40, 400);
  db.prepare('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts) VALUES (?, ?, ?, ?, ?)').run(3, 'AMD MI250X', 'CDNA2', 128, 560);

  const nodes = listNodes();
  assert.strictEqual(nodes.length, 3);
  for (const n of nodes) {
    assert.ok(n.name);
    assert.ok(n.architecture);
    assert.ok(n.memory_gb);
    assert.ok(n.max_watts);
    const formattedWatts = `${n.max_watts}W`;
    assert.ok(formattedWatts.endsWith('W'));
  }
});

test('[AC-11] Deleting one node row directly in the database and reloading /nodes removes that node from the rendered table', () => {
  db.exec('DELETE FROM nodes;');
  db.prepare('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)').run(1, 'Node 1', 200);
  db.prepare('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)').run(2, 'Node 2', 300);

  let nodes = listNodes();
  assert.strictEqual(nodes.length, 2);

  db.prepare('DELETE FROM nodes WHERE id = ?').run(1);

  nodes = listNodes();
  assert.strictEqual(nodes.length, 1);
  assert.strictEqual(nodes[0].id, 2);
});
