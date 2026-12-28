// Checks for the Gemini REST request and response handling. Uses a fake fetch, never the real API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GEMINI_MODEL, GEMINI_BASE, buildScanRequest, parseGeminiResponse, requestPageRead, testGeminiKey, ReaderError,
} from '../js/gemini.js';

const PHOTO = { base64: 'aGVsbG8=', mimeType: 'image/jpeg' };

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test('request body has the inline image, the prompt and the fixed JSON schema', () => {
  const req = buildScanRequest(PHOTO);
  assert.equal(req.contents[0].parts[0].inline_data.mime_type, 'image/jpeg');
  assert.equal(req.contents[0].parts[0].inline_data.data, 'aGVsbG8=');
  assert.equal(typeof req.contents[0].parts[1].text, 'string');
  assert.match(req.contents[0].parts[1].text, /name_raw/);
  assert.equal(req.generationConfig.responseMimeType, 'application/json');
  const schema = req.generationConfig.responseSchema;
  assert.deepEqual(schema.required, ['date', 'lines']);
  assert.deepEqual(Object.keys(schema.properties), ['date', 'lines']);
  assert.deepEqual(schema.properties.lines.items.required, ['name_raw', 'count', 'price', 'confidence']);
  assert.equal(schema.properties.lines.items.properties.count.nullable, true);
  assert.equal(schema.properties.lines.items.properties.price.nullable, true);
  assert.deepEqual(req.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
});

test('requestPageRead sends the key only in the x-goog-api-key header', async () => {
  let seenUrl = '';
  let seenInit = null;
  const fakeFetch = async (url, init) => {
    seenUrl = url;
    seenInit = init;
    return jsonResponse(200, {
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"date":"2026-12-28","lines":[]}' }] } }],
    });
  };
  const SECRET = 'test-key-not-real-123';
  const text = await requestPageRead({ apiKey: SECRET, photo: PHOTO, fetchImpl: fakeFetch });
  assert.equal(seenUrl, `${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent`);
  assert.ok(!seenUrl.includes(SECRET), 'the key must never be in the URL');
  assert.equal(seenInit.method, 'POST');
  assert.equal(seenInit.headers['x-goog-api-key'], SECRET);
  assert.ok(!JSON.stringify(seenInit.headers).includes('Authorization'));
  assert.ok(!String(seenInit.body).includes(SECRET), 'the key must never be in the body');
  const body = JSON.parse(seenInit.body);
  assert.equal(body.contents[0].parts[0].inline_data.data, 'aGVsbG8=');
  assert.equal(text, '{"date":"2026-12-28","lines":[]}');
  assert.equal(GEMINI_MODEL, 'gemini-3.8-flash');
});

test('parseGeminiResponse skips thinking parts and joins text parts', () => {
  const data = {
    candidates: [{
      finishReason: 'STOP',
      content: { parts: [{ text: 'thinking...', thought: true }, { text: '{"date":null,' }, { text: '"lines":[]}' }] },
    }],
  };
  assert.equal(parseGeminiResponse(data), '{"date":null,"lines":[]}');
});

test('parseGeminiResponse rejects blocked, empty and broken answers', () => {
  assert.throws(() => parseGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }), (e) => e instanceof ReaderError && e.code === 'blocked');
  assert.throws(() => parseGeminiResponse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }), (e) => e.code === 'blocked');
  assert.throws(() => parseGeminiResponse({ candidates: [] }), (e) => e.code === 'empty');
  assert.throws(() => parseGeminiResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'x' }] } }] }), (e) => e.code === 'empty');
  assert.throws(() => parseGeminiResponse({}), (e) => e.code === 'empty');
});

test('requestPageRead maps API errors to friendly codes', async () => {
  const cases = [
    [400, { error: { message: 'API key not valid. Please pass a valid API key.' } }, 'bad-key'],
    [401, { error: { message: 'unauthenticated' } }, 'bad-key'],
    [403, { error: { message: 'permission denied' } }, 'bad-key'],
    [429, { error: { message: 'quota exceeded' } }, 'quota'],
    [404, { error: { message: 'model not found' } }, 'model'],
    [500, { error: { message: 'internal' } }, 'server'],
    [503, {}, 'server'],
    [418, {}, 'api'],
  ];
  for (const [status, body, code] of cases) {
    await assert.rejects(
      requestPageRead({ apiKey: 'test-key-value', photo: PHOTO, fetchImpl: async () => jsonResponse(status, body), retryDelays: [0, 0] }),
      (e) => e instanceof ReaderError && e.code === code && !e.message.includes('test-key-value'),
      `status ${status} should give ${code}`,
    );
  }
});

test('requestPageRead handles timeout, network failure, broken JSON and a missing key', async () => {
  const abortErr = new Error('aborted');
  abortErr.name = 'AbortError';
  let abortCalls = 0;
  await assert.rejects(
    requestPageRead({ apiKey: 'k', photo: PHOTO, retryDelays: [0, 0], fetchImpl: async () => { abortCalls += 1; throw abortErr; } }),
    (e) => e.code === 'timeout',
  );
  assert.equal(abortCalls, 1, 'a stopped read is not tried again');
  await assert.rejects(
    requestPageRead({ apiKey: 'k', photo: PHOTO, retryDelays: [0, 0], fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    (e) => e.code === 'network',
  );
  await assert.rejects(
    requestPageRead({ apiKey: 'k', photo: PHOTO, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad'); } }) }),
    (e) => e.code === 'empty',
  );
  let called = false;
  await assert.rejects(
    requestPageRead({ apiKey: '   ', photo: PHOTO, fetchImpl: async () => { called = true; return jsonResponse(200, {}); } }),
    (e) => e.code === 'no-key',
  );
  assert.equal(called, false, 'no request is sent without a key');
});

test('testGeminiKey uses a free GET and reports the result', async () => {
  let seenUrl = '';
  let seenInit = null;
  const okFetch = async (url, init) => {
    seenUrl = url;
    seenInit = init;
    return jsonResponse(200, { name: `models/${GEMINI_MODEL}` });
  };
  const ok = await testGeminiKey('good-key', okFetch);
  assert.deepEqual(ok, { ok: true, message: 'The key works.' });
  assert.equal(seenUrl, `${GEMINI_BASE}/models/${GEMINI_MODEL}`);
  assert.equal(seenInit.method, 'GET');
  assert.equal(seenInit.headers['x-goog-api-key'], 'good-key');
  assert.ok(!seenUrl.includes('good-key'));

  const bad = await testGeminiKey('bad-key', async () => jsonResponse(400, { error: { message: 'API key not valid.' } }));
  assert.equal(bad.ok, false);
  assert.match(bad.message, /key is not valid/i);

  const limited = await testGeminiKey('busy-key', async () => jsonResponse(429, { error: { message: 'quota' } }));
  assert.equal(limited.ok, true);

  const offline = await testGeminiKey('any-key', async () => { throw new TypeError('Failed to fetch'); }, { retryDelays: [0] });
  assert.equal(offline.ok, false);
  assert.match(offline.message, /internet/i);

  const empty = await testGeminiKey('', okFetch);
  assert.equal(empty.ok, false);
  assert.match(empty.message, /Add your key/);
});

test('requestPageRead waits and tries again when Google is busy (5xx)', async () => {
  const retries = [];
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse(503, { error: { message: 'The model is overloaded.' } });
    return jsonResponse(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"date":null,"lines":[]}' }] } }] });
  };
  const text = await requestPageRead({
    apiKey: 'k', photo: PHOTO, fetchImpl: fakeFetch, retryDelays: [0, 0],
    onRetry: (attempt, total) => retries.push([attempt, total]),
  });
  assert.equal(calls, 2);
  assert.equal(text, '{"date":null,"lines":[]}');
  assert.deepEqual(retries, [[1, 2]]);
});

test('requestPageRead gives up after the retries and does not retry a quota or key error', async () => {
  let busyCalls = 0;
  await assert.rejects(
    requestPageRead({ apiKey: 'k', photo: PHOTO, retryDelays: [0, 0], fetchImpl: async () => { busyCalls += 1; return jsonResponse(503, {}); } }),
    (e) => e.code === 'server',
  );
  assert.equal(busyCalls, 3, 'one try plus two retries');

  let quotaCalls = 0;
  await assert.rejects(
    requestPageRead({ apiKey: 'k', photo: PHOTO, retryDelays: [0, 0], fetchImpl: async () => { quotaCalls += 1; return jsonResponse(429, { error: { message: 'quota' } }); } }),
    (e) => e.code === 'quota',
  );
  assert.equal(quotaCalls, 1, 'a quota error is not retried');
});

test('requestPageRead tries again after a dropped connection', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('Failed to fetch');
    return jsonResponse(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"date":null,"lines":[]}' }] } }] });
  };
  const text = await requestPageRead({ apiKey: 'k', photo: PHOTO, fetchImpl: fakeFetch, retryDelays: [0] });
  assert.equal(calls, 2);
  assert.equal(text, '{"date":null,"lines":[]}');
});

test('testGeminiKey tries again when Google is busy', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse(503, { error: { message: 'overloaded' } });
    return jsonResponse(200, { name: `models/${GEMINI_MODEL}` });
  };
  const res = await testGeminiKey('good-key', fakeFetch, { retryDelays: [0] });
  assert.equal(calls, 2);
  assert.deepEqual(res, { ok: true, message: 'The key works.' });
});
