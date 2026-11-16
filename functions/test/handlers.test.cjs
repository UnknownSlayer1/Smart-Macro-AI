const test = require('node:test');
const assert = require('node:assert/strict');
process.env.GCLOUD_PROJECT = 'demo-smartmacro-tests';
const api = require('../lib/index');
const Stripe = require('stripe');
const origin = 'https://smart-macro-ai-v1.vercel.app';
const context = { auth: { uid: 'test-user', token: {} }, rawRequest: { headers: { origin } } };
test('both paid services reject unauthenticated calls before accessing providers', async () => {
  const unauthenticated = { rawRequest: { headers: { origin } } };
  await assert.rejects(() => api.generateNutritionContent.run({}, unauthenticated), { code: 'unauthenticated' });
  await assert.rejects(() => api.createStripeCheckoutSession.run({}, unauthenticated), { code: 'unauthenticated' });
});
test('valid authentication does not allow an unapproved website', async () => {
  const blocked = { ...context, rawRequest: { headers: { origin: 'https://evil.example' } } };
  await assert.rejects(() => api.generateNutritionContent.run({}, blocked), { code: 'permission-denied' });
  await assert.rejects(() => api.createStripeCheckoutSession.run({}, blocked), { code: 'permission-denied' });
});
test('malformed AI input is rejected before usage or provider access', async () => {
  await assert.rejects(() => api.generateNutritionContent.run({}, context), { code: 'invalid-argument' });
});
function response() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, send(body) { this.body = body; return this; } };
}
test('unsigned Stripe requests are rejected', async () => {
  const res = response();
  await api.stripeWebhook.run({ method: 'POST', headers: {}, rawBody: Buffer.from('{}') }, res);
  assert.equal(res.statusCode, 400);
});
test('Stripe verifies the exact raw body and accepts valid signed unrelated events', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_unit_test_only';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_unit_test_only';
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const payload = JSON.stringify({ id: 'evt_unit', type: 'account.updated', data: { object: {} } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const good = response();
  await api.stripeWebhook.run({ method: 'POST', headers: { 'stripe-signature': signature }, rawBody: Buffer.from(payload) }, good);
  assert.equal(good.statusCode, 200);
  const bad = response();
  await api.stripeWebhook.run({ method: 'POST', headers: { 'stripe-signature': signature }, rawBody: Buffer.from(payload + ' ') }, bad);
  assert.equal(bad.statusCode, 400);
});
