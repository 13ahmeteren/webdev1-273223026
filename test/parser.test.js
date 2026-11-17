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

  await assert.rejects(async () => {
    await parseProfilerOutput('some log text', { client: fakeClient, apiKey: 'fake-key' });
  }, (err) => err instanceof ValidationError);
});
