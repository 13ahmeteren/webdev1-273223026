import test from 'node:test';
import assert from 'node:assert';
import { parseProfilerOutput } from '../src/services/parser.js';
import { ValidationError } from '../src/services/runs.js';

test('parseProfilerOutput extracts valid metrics with fake client', async () => {
  const fakeClient = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '```json\n{"runtimeMs": 1400, "wattage": 210}\n```' }] } }],
    }),
  });

  const res = await parseProfilerOutput('kernel run 1400ms 210W', {
    client: fakeClient,
    apiKey: 'fake-key',
    timeoutMs: 3000,
  });
  assert.strictEqual(res.runtimeMs, 1400);
  assert.strictEqual(res.wattage, 210);
  assert.strictEqual(res.source, 'model');
});

test('[AC-6] parseProfilerOutput falls back when apiKey is missing or omitted', async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const res1 = await parseProfilerOutput('runtimeMs: 1250 wattage: 190');
    assert.strictEqual(res1.runtimeMs, 1250);
    assert.strictEqual(res1.wattage, 190);
    assert.strictEqual(res1.source, 'fallback');

    process.env.GEMINI_API_KEY = 'env-key';
    const fakeClient = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"runtimeMs": 55, "wattage": 110}' }] } }],
      }),
    });
    const res2 = await parseProfilerOutput('55ms 110W', { client: fakeClient });
    assert.strictEqual(res2.source, 'model');
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    else delete process.env.GEMINI_API_KEY;
  }
});

test('parseProfilerOutput falls back when fake client rejects, returns non-ok, or returns empty structure', async () => {
  const rejectClient = async () => {
    throw new Error('Timeout or network failure');
  };
  const r1 = await parseProfilerOutput('kernel 1100ms at 175W', { client: rejectClient, apiKey: 'fake-key' });
  assert.strictEqual(r1.runtimeMs, 1100);
  assert.strictEqual(r1.wattage, 175);
  assert.strictEqual(r1.source, 'fallback');

  const errorClient = async () => ({ ok: false, status: 429 });
  const r2 = await parseProfilerOutput('500ms 100W', { client: errorClient, apiKey: 'fake-key' });
  assert.strictEqual(r2.source, 'fallback');

  const malformedClient = async () => ({ ok: true, json: async () => ({ candidates: [] }) });
  const r3 = await parseProfilerOutput('600ms 120W', { client: malformedClient, apiKey: 'fake-key' });
  assert.strictEqual(r3.source, 'fallback');

  const emptyTextClient = async () => ({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: '' }] } }] }),
  });
  const r4 = await parseProfilerOutput('650ms 125W', { client: emptyTextClient, apiKey: 'fake-key' });
  assert.strictEqual(r4.source, 'fallback');

  const nonJsonClient = async () => ({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: 'runtime 700ms power 130W' }] } }] }),
  });
  const r5 = await parseProfilerOutput('log', { client: nonJsonClient, apiKey: 'fake-key' });
  assert.strictEqual(r5.runtimeMs, 700);
  assert.strictEqual(r5.wattage, 130);
  assert.strictEqual(r5.source, 'model');
});

test('parseProfilerOutput rejects invalid or negative runtime and wattage across all validation branches', async () => {
  const mkClient = (obj) => async () => ({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }),
  });

  await assert.rejects(
    () => parseProfilerOutput('log', { client: mkClient({ runtimeMs: 'bad', wattage: 100 }), apiKey: 'k' }),
    ValidationError
  );
  await assert.rejects(
    () => parseProfilerOutput('log', { client: mkClient({ runtimeMs: -10, wattage: 100 }), apiKey: 'k' }),
    ValidationError
  );
  await assert.rejects(
    () => parseProfilerOutput('log', { client: mkClient({ runtimeMs: 100, wattage: 'bad' }), apiKey: 'k' }),
    ValidationError
  );
  await assert.rejects(
    () => parseProfilerOutput('log', { client: mkClient({ runtimeMs: 100, wattage: -5 }), apiKey: 'k' }),
    ValidationError
  );
  await assert.rejects(() => parseProfilerOutput('no numbers at all', { apiKey: '' }), ValidationError);
});
