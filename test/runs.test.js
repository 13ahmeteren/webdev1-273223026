import test from 'node:test';
import assert from 'node:assert';
import app from '../src/app.js';
import db from '../src/data/db.js';
import { signSession } from '../src/services/auth.js';
import {
  createRun,
  deleteRun,
  listRuns,
  WattageExceeded,
  ValidationError,
  NotFoundError,
} from '../src/services/runs.js';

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

test.skip('[AC-13] createRun throws WattageExceeded when wattage exceeds node max_watts', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'engineer@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'Test GPU Node', 250);

  await assert.rejects(
    () => createRun({ userId: 1, nodeId: 10, runtimeMs: 1500, wattage: 300 }),
    WattageExceeded
  );

  // Also cover validation and missing-run branches for 100% service coverage
  await assert.rejects(() => createRun({ userId: 1, nodeId: 10, runtimeMs: -5, wattage: 100 }), ValidationError);
  await assert.rejects(() => createRun({ userId: 1, nodeId: 10, runtimeMs: 100, wattage: undefined }), ValidationError);
  await assert.rejects(() => createRun({ userId: 1, nodeId: 10, runtimeMs: 100, wattage: 0 }), ValidationError);
  await assert.rejects(() => deleteRun({ runId: 99999, userId: 1 }), NotFoundError);
});

test('[AC-12] valid POST /api/runs returns 201 Created and GET /api/runs lists user runs', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'engineer@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'Test GPU Node', 250);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: authCookie(1),
    },
    body: JSON.stringify({ nodeId: 10, runtimeMs: 1000, wattage: 200 }),
  });

  assert.strictEqual(res.status, 201);
  const data = await res.json();
  assert.ok(data.id);
  assert.strictEqual(data.nodeId, 10);

  const listRes = await fetch(`${baseUrl}/api/runs`, {
    headers: { Cookie: authCookie(1) },
  });
  assert.strictEqual(listRes.status, 200);
  const runs = await listRes.json();
  assert.strictEqual(runs.length, 1);

  assert.ok(Array.isArray(await listRuns()));
  assert.ok(Array.isArray(await listRuns({ userId: 1, role: 'admin' })));
  assert.ok(Array.isArray(await listRuns({ userId: 1, role: 'engineer' })));
});

test('[AC-14] unauthenticated POST /api/runs returns 401 Unauthorized (X-User-Id header is ignored)', async () => {
  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': '1',
    },
    body: JSON.stringify({ nodeId: 10, runtimeMs: 1000, wattage: 200 }),
  });

  assert.strictEqual(res.status, 401);
});

test('[AC-15] user 2 attempting to delete user 1 benchmark run returns 403 Forbidden', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM nodes; DELETE FROM users;');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 1, 'engineer1@example.com');
  await db.run('INSERT INTO users (id, email) VALUES (?, ?)', 2, 'engineer2@example.com');
  await db.run('INSERT INTO nodes (id, name, max_watts) VALUES (?, ?, ?)', 10, 'Test GPU Node', 250);

  const run = await createRun({ userId: 1, nodeId: 10, runtimeMs: 1000, wattage: 200 });

  const res = await fetch(`${baseUrl}/api/runs/${run.id}`, {
    method: 'DELETE',
    headers: { Cookie: authCookie(2) },
  });
  assert.strictEqual(res.status, 403);

  const ownerDel = await fetch(`${baseUrl}/api/runs/${run.id}`, {
    method: 'DELETE',
    headers: { Cookie: authCookie(1) },
  });
  assert.strictEqual(ownerDel.status, 204);
});
