const test = require('node:test');
const assert = require('node:assert/strict');
const { requireAllowedOrigin, validateAIRequest, nextUsage, premium } = require(process.env.SECURITY_TEST_SOURCE === 'true' ? '../src/security.ts' : '../lib/security');
test('only the application and explicit local origins are accepted', () => {
  assert.equal(requireAllowedOrigin('https://smart-macro-ai-v1.vercel.app'), 'https://smart-macro-ai-v1.vercel.app');
  assert.equal(requireAllowedOrigin('http://localhost:5173'), 'http://localhost:5173');
  for (const origin of [undefined, 'null', 'https://evil.example', 'https://smart-macro-ai-v1.vercel.app.evil.example', 'http://localhost.evil.example:5173']) {
    assert.throws(() => requireAllowedOrigin(origin), { code: 'permission-denied' });
  }
});
test('untrusted model and options are not passed to Gemini', () => {
  const parsed = validateAIRequest({ operation: 'diary', contents: 'Food log', schema: { type: 'OBJECT' }, apiKey: 'bad', model: 'expensive', maxOutputTokens: 100000 });
  assert.deepEqual(Object.keys(parsed).sort(), ['contents', 'operation', 'schema']);
});
test('invalid and oversized AI requests are rejected', () => {
  for (const data of [null, {}, { operation: 'diary', contents: 'x'.repeat(60001), schema: {} },
    { operation: 'image', contents: { parts: [{ fileData: { fileUri: 'https://example.com' } }, { text: 'test' }] }, schema: {} }]) {
    assert.throws(() => validateAIRequest(data), { code: 'invalid-argument' });
  }
});
test('valid image bytes are accepted and extra fields are discarded', () => {
  const value = validateAIRequest({ operation: 'image', schema: {}, contents: { role: 'system', parts: [
    { inlineData: { mimeType: 'image/png', data: 'aGVsbG8=' }, fileData: { fileUri: 'https://example.com' } }, { text: 'Read this label' }] } });
  assert.equal(value.contents.parts[0].inlineData.mimeType, 'image/png');
  assert.equal(value.contents.role, undefined);
  assert.equal(value.contents.parts[0].fileData, undefined);
});
test('free analyses cannot be reset by a new day or clearing browser storage', () => {
  assert.throws(() => nextUsage({ freeAnalyses: 3 }, 'diary', false, 864000000), { code: 'resource-exhausted' });
  assert.equal(nextUsage({ freeAnalyses: 2 }, 'diary', false).freeAnalyses, 3);
});
test('premium reports require an active subscription', () => {
  assert.throws(() => nextUsage({}, 'micronutrients', false), { code: 'permission-denied' });
  assert.equal(premium('active'), true);
  assert.equal(premium('trialing'), true);
  for (const status of ['canceled', 'past_due', 'incomplete', undefined]) assert.equal(premium(status), false);
});
test('premium users still have a server rate limit', () => {
  const now = 180000;
  assert.throws(() => nextUsage({ minute: 3, minuteCount: 10 }, 'diary', true, now), { code: 'resource-exhausted' });
  assert.throws(() => nextUsage({ day: 0, dayCount: 200 }, 'image', true, now), { code: 'resource-exhausted' });
  assert.equal(nextUsage({ minute: 2, minuteCount: 10 }, 'image', false, now).minuteCount, 1);
});
