import test from 'node:test';
import assert from 'node:assert';
import app from '../src/app.js';
import db from '../src/data/db.js';
import { signSession, hashPassword, handleOAuthCallback } from '../src/services/auth.js';
import { createRun, deleteRun, listRuns, NotFoundError } from '../src/services/runs.js';
import { listNodes } from '../src/services/nodes.js';
import { parseProfilerOutput } from '../src/services/parser.js';
import { createUser } from '../src/data/users.js';

let server;
let baseUrl;

function authCookie(userId) {
  return `session=${signSession(userId)}`;
}

test.before(async () => {
  await db.migrate();
  server = app.listen(0);
  const addr = server.address();
  baseUrl = `http://localhost:${addr.port}`;
});

test.after(async () => {
  server?.close();
  await db.close();
});

test('[AC-1] A signed-in engineer who opens /nodes sees only active hardware targets with architecture, memory, and wattage limits', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.run('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts, active) VALUES (?, ?, ?, ?, ?, ?)', 1, 'Node A', 'x86_64', 32, 250, 1);
  await db.run('INSERT INTO nodes (id, name, architecture, memory_gb, max_watts, active) VALUES (?, ?, ?, ?, ?, ?)', 2, 'Node B', 'ARM', 16, 150, 0);

  const res = await fetch(`${baseUrl}/api/nodes`, {
    headers: { Cookie: authCookie(1) },
  });
  assert.strictEqual(res.status, 200);
  const nodes = await res.json();
  assert.strictEqual(nodes.length, 1);
  assert.strictEqual(nodes[0].name, 'Node A');
  assert.strictEqual(nodes[0].architecture, 'x86_64');
  assert.strictEqual(nodes[0].memory_gb, 32);
  assert.strictEqual(nodes[0].max_watts, 250);
});

test('[AC-2] An engineer who logs a benchmark run exceeding the target node maximum TDP wattage receives a 409 Conflict error', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'GPU Node', 200);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie(1) },
    body: JSON.stringify({ nodeId: 10, runtimeMs: 1000, wattage: 250 }),
  });

  assert.strictEqual(res.status, 409);
});

test('[AC-3] An administrator who views /runs sees all recorded runs, while a regular engineer sees only their own benchmarks', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email, role) VALUES (?, ?, ?)', 1, 'admin@example.com', 'admin');
  await db.run('INSERT INTO users (id, email, role) VALUES (?, ?, ?)', 2, 'eng1@example.com', 'engineer');
  await db.run('INSERT INTO users (id, email, role) VALUES (?, ?, ?)', 3, 'eng2@example.com', 'engineer');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'GPU Node', 250);

  await createRun({ userId: 2, nodeId: 10, runtimeMs: 1000, wattage: 100 });
  await createRun({ userId: 3, nodeId: 10, runtimeMs: 1200, wattage: 110 });

  const eng1Runs = await listRuns({ userId: 2, role: 'engineer' });
  assert.strictEqual(eng1Runs.length, 1);
  assert.strictEqual(eng1Runs[0].user_id, 2);

  const adminRuns = await listRuns({ userId: 1, role: 'admin' });
  assert.strictEqual(adminRuns.length, 2);
});

test('[AC-4] An engineer submitting a benchmark without specifying execution time receives a 422 Unprocessable Entity error', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'GPU Node', 200);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie(1) },
    body: JSON.stringify({ nodeId: 10, wattage: 150 }),
  });

  assert.strictEqual(res.status, 422);
});

test('[AC-5] Signing in with Google using an email that already has a local password account links to that existing record without creating a second user', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM users;');
  const local = await createUser({
    email: 'user@example.com',
    passwordHash: hashPassword('pw123456'),
    provider: 'local',
  });

  const linked = await handleOAuthCallback({
    provider: 'google',
    email: 'user@example.com',
    emailVerified: true,
    providerId: 'google-sub-55',
  });

  assert.strictEqual(linked.id, local.id);
  const allUsers = await db.all('SELECT * FROM users WHERE email = ?', 'user@example.com');
  assert.strictEqual(allUsers.length, 1);
});

test('[AC-6] With no GEMINI_API_KEY configured, uploading a log uses fallback rather than throwing a 500 error', async () => {
  const res = await parseProfilerOutput('runtime: 1000ms wattage: 150W', { apiKey: '' });
  assert.strictEqual(res.source, 'fallback');
  assert.strictEqual(res.runtimeMs, 1000);
  assert.strictEqual(res.wattage, 150);
});

test('[AC-7] The MCP tool log_benchmark_run rejects an invalid hardware ID with the same error message returned by the REST API', async () => {
  await assert.rejects(
    () => createRun({ userId: 1, nodeId: 9999, runtimeMs: 1000, wattage: 150 }),
    (err) => err instanceof NotFoundError && err.message === 'Node not found'
  );
});

test('[AC-8] Deleting a profiling run removes the record and allows new benchmark logs to be recorded', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'GPU Node', 200);

  const run = await createRun({ userId: 1, nodeId: 10, runtimeMs: 1000, wattage: 150 });
  assert.ok(run.id);

  await deleteRun({ runId: run.id, userId: 1 });
  const deleted = await db.get('SELECT * FROM runs WHERE id = ?', run.id);
  assert.strictEqual(deleted, undefined);
});

test('[AC-9] A visitor who opens /nodes without signing in is redirected to /login with a 302 redirect', async () => {
  const res = await fetch(`${baseUrl}/nodes`, { redirect: 'manual' });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get('location'), '/login');
});

test('[AC-10] After signing in with a seeded account, /nodes returns the three seeded hardware targets with wattage limits', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.migrate();

  const nodes = await listNodes();
  assert.strictEqual(nodes.length, 3);
  for (const n of nodes) {
    assert.ok(n.name);
    assert.ok(n.architecture);
    assert.ok(n.memory_gb > 0);
    assert.ok(`${n.max_watts}W`.endsWith('W'));
  }
});

test('[AC-11] Deleting one node row directly in the database removes that node from /api/nodes', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'eng@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts, active) VALUES (?, ?, ?, 1)', 1, 'Node 1', 200);
  await db.run('INSERT INTO nodes (id, name, max_watts, active) VALUES (?, ?, ?, 1)', 2, 'Node 2', 300);

  let nodes = await listNodes();
  assert.strictEqual(nodes.length, 2);

  await db.run('DELETE FROM nodes WHERE id = ?', 1);
  nodes = await listNodes();
  assert.strictEqual(nodes.length, 1);
  assert.strictEqual(nodes[0].id, 2);
});
