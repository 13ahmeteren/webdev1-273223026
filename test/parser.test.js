import test from 'node:test';
import assert from 'node:assert';
import { parseProfilerOutput } from '../src/services/parser.js';
import { ValidationError } from '../src/services/runs.js';

test('parseProfilerOutput extracts valid metrics with fake client', async () => {
  const fakeClient = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ runtimeMs: 1400, wattage: 210 }) }]
        }
      }]
    })
  });

  const res = await parseProfilerOutput('kernel run 1400ms 210W', { client: fakeClient, apiKey: 'fake-key' });
  assert.strictEqual(res.runtimeMs, 1400);
  assert.strictEqual(res.wattage, 210);
  assert.strictEqual(res.source, 'model');
});

test('[AC-6] parseProfilerOutput falls back when apiKey is missing', async () => {
  const res = await parseProfilerOutput('runtime: 1250ms, wattage: 190W', { apiKey: '' });
  assert.strictEqual(res.runtimeMs, 1250);
  assert.strictEqual(res.wattage, 190);
  assert.strictEqual(res.source, 'fallback');
});

test('parseProfilerOutput falls back when fake client rejects or times out', async () => {
  const fakeClient = async () => { throw new Error('Timeout or network failure'); };
  const res = await parseProfilerOutput('runtime: 1100ms, wattage: 175W', { client: fakeClient, apiKey: 'fake-key' });
  assert.strictEqual(res.runtimeMs, 1100);
  assert.strictEqual(res.wattage, 175);
  assert.strictEqual(res.source, 'fallback');
});

test('parseProfilerOutput output validation rejects invalid or negative model output', async () => {
  const fakeClient = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ runtimeMs: -200, wattage: 150 }) }]
        }
      }]
    })
  });

  await assert.rejects(
    async () => { await parseProfilerOutput('some log text', { client: fakeClient, apiKey: 'fake-key' }); },
    ValidationError
  );
});

test('parseProfilerOutput handles non-ok response, missing text part, non-JSON text, and fallback validation failure', async () => {
  // 1. Non-ok response
  const client1 = async () => ({ ok: false, status: 500 });
  const res1 = await parseProfilerOutput('runtime 500ms 100W', { client: client1, apiKey: 'fake-key' });
  assert.strictEqual(res1.source, 'fallback');

  // 2. Missing text part
  const client2 = async () => ({ ok: true, json: async () => ({ candidates: [{}] }) });
  const res2 = await parseProfilerOutput('runtime 600ms 120W', { client: client2, apiKey: 'fake-key' });
  assert.strictEqual(res2.source, 'fallback');

  // 3. Non-JSON text part (exercises catch -> fallbackExtractValues)
  const client3 = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: 'runtime 700ms power 130W' }] } }]
    })
  });
  const res3 = await parseProfilerOutput('runtime 700ms power 130W', { client: client3, apiKey: 'fake-key' });
  assert.strictEqual(res3.runtimeMs, 700);
  assert.strictEqual(res3.wattage, 130);
  assert.strictEqual(res3.source, 'model');

  // 4. Fallback validation failure (no valid positive numbers)
  await assert.rejects(
    async () => { await parseProfilerOutput('no numbers in this text', { apiKey: '' }); }
  );
});
