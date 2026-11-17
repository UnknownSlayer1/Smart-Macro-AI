import test from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { createHandlers } from '../.server-build/server/handlers.js';
import { RequestError } from '../.server-build/server/security.js';
import { dependencies as runtime } from '../.server-build/server/runtime.js';

const origin = 'https://smart-macro-ai-v1.vercel.app';
const stripe = new Stripe('sk_test_unit_test_only');
const signingSecret = 'whsec_unit_test_only';
function request(path, body = {}, headers = {}, method = 'POST') {
  return new Request(origin + path, {
    method, headers: { origin, 'content-type': 'application/json', authorization: 'Bearer verified-test-token', ...headers },
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}
function setup(initial = {}) {
  const records = new Map(Object.entries(initial));
  let tail = Promise.resolve();
  const calls = { provider: [], checkout: [], tokens: [], subscriptions: [] };
  const db = {
    collection: name => ({ doc: id => ({ path: name + '/' + id }) }),
    runTransaction: callback => {
      const run = tail.then(async () => {
        const pending = [];
        const result = await callback({
          get: async ref => ({ exists: records.has(ref.path), data: () => records.get(ref.path) }),
          set: (ref, data, options) => pending.push([ref.path, options?.merge ? { ...records.get(ref.path), ...data } : data]),
        });
        for (const [path, data] of pending) records.set(path, data);
        return result;
      });
      tail = run.catch(() => {});
      return run;
    },
  };
  const state = { subscription: { id: 'sub_test', created: 10, customer: 'cus_test', status: 'active', metadata: { firebaseUID: 'user-1' } } };
  const deps = {
    db: () => db,
    verifyToken: async token => {
      calls.tokens.push(token);
      if (token !== 'verified-test-token') throw new RequestError('unauthenticated', 'Please sign in again.');
      return { uid: 'user-1' };
    },
    secret: name => ({ GEMINI_API_KEY: 'private-gemini-test-key', STRIPE_PRICE_ID: 'price_test', STRIPE_WEBHOOK_SECRET: signingSecret })[name],
    stripe: () => ({
      webhooks: stripe.webhooks,
      checkout: { sessions: { create: async (...args) => { calls.checkout.push(args); return { id: 'cs_test', url: 'https://checkout.stripe.com/test' }; } } },
      subscriptions: { retrieve: async id => { calls.subscriptions.push(id); return state.subscription; } },
    }),
    fetch: async (...args) => { calls.provider.push(args); return Response.json({ candidates: [{ content: { parts: [{ text: '{"summary":"ok"}' }] } }] }); },
    now: () => 180000,
    timestamp: () => 'server-time',
  };
  return { deps, calls, records, state, handlers: createHandlers(deps) };
}
const diary = { operation: 'diary', contents: 'Food log', schema: { type: 'OBJECT' } };
function signed(event, tamper = '') {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: signingSecret });
  // Webhooks have no browser Origin or user token.
  return new Request(origin + '/api/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body: payload + tamper });
}
function event(id, created, type = 'customer.subscription.updated') {
  return { id, created, type, data: { object: { id: 'sub_test' } } };
}

test('missing and invalid tokens cannot call Gemini or Stripe', async () => {
  const s = setup();
  for (const handler of [s.handlers.gemini, s.handlers.checkout]) {
    for (const authorization of ['', 'Bearer forged-token']) {
      assert.equal((await handler(request('/api/test', diary, { authorization }))).status, 401);
    }
  }
  assert.equal(s.calls.provider.length, 0);
  assert.equal(s.calls.checkout.length, 0);
});

test('disallowed origins fail before token or provider access', async () => {
  const s = setup();
  assert.equal((await s.handlers.gemini(request('/api/gemini', diary, { origin: 'https://evil.example' }))).status, 403);
  assert.equal(s.calls.tokens.length, 0);
});

test('routes reject GET and malformed or oversized JSON before provider access', async () => {
  const s = setup();
  for (const handler of Object.values(s.handlers)) {
    assert.equal((await handler(request('/api/test', {}, {}, 'GET'))).status, 405);
  }
  for (const body of ['{', 'x'.repeat(3000001), JSON.stringify({ ...diary, contents: 'x'.repeat(60001) })]) {
    assert.equal((await s.handlers.gemini(request('/api/gemini', body))).status, 400);
  }
  assert.equal((await s.handlers.gemini(request('/api/gemini', diary, { 'content-type': 'text/plain' }))).status, 400);
  assert.equal(s.calls.provider.length, 0);
});

test('Gemini uses server credentials and returns only response text', async () => {
  const s = setup();
  const response = await s.handlers.gemini(request('/api/gemini', { ...diary, model: 'expensive', apiKey: 'client-key' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { text: '{"summary":"ok"}' });
  const [url, init] = s.calls.provider[0];
  assert.equal(url.includes('private-gemini-test-key'), false);
  assert.equal(url.includes('expensive'), false);
  assert.equal(init.headers['x-goog-api-key'], 'private-gemini-test-key');
  assert.equal(JSON.parse(init.body).generationConfig.maxOutputTokens, 4096);
  assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 1);
});

test('concurrent free analyses cannot exceed the durable allowance', async () => {
  const s = setup({ '_aiUsage/user-1': { freeAnalyses: 2 } });
  const responses = await Promise.all([s.handlers.gemini(request('/api/gemini', diary)), s.handlers.gemini(request('/api/gemini', diary))]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 429]);
  assert.equal(s.calls.provider.length, 1);
  assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 3);
});

test('failed AI requests restore the free allowance and hide provider details', async () => {
  const s = setup();
  s.deps.fetch = async () => { throw new Error('private-provider-secret'); };
  const response = await s.handlers.gemini(request('/api/gemini', diary));
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes('private-provider-secret'), false);
  assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 0);
  assert.equal(s.records.get('_aiUsage/user-1').minuteCount, 1);
});

test('client premium claims cannot unlock reports', async () => {
  const s = setup();
  assert.equal((await s.handlers.gemini(request('/api/gemini', { ...diary, operation: 'micronutrients', isPremium: true }))).status, 403);
  assert.equal(s.calls.provider.length, 0);
});

test('checkout binds price, customer, UID and return URL to trusted server data', async () => {
  const s = setup({ 'users/user-1': { stripeCustomerId: 'cus_owned' } });
  const input = { uid: 'victim', priceId: 'price_free', customer: 'cus_victim', returnUrl: 'https://evil.example' };
  const response = await s.handlers.checkout(request('/api/checkout', input));
  assert.equal(response.status, 200);
  const [params, options] = s.calls.checkout[0];
  assert.equal(params.client_reference_id, 'user-1');
  assert.equal(params.customer, 'cus_owned');
  assert.equal(params.line_items[0].price, 'price_test');
  assert.equal(params.success_url, origin + '/?success=true');
  assert.equal(params.subscription_data.metadata.firebaseUID, 'user-1');
  await s.handlers.checkout(request('/api/checkout', {}));
  assert.equal(s.calls.checkout[1][1].idempotencyKey, options.idempotencyKey);
});

test('existing premium and repeated checkout requests are blocked before Stripe', async () => {
  const premium = setup({ 'users/user-1': { subscriptionStatus: 'active' } });
  assert.equal((await premium.handlers.checkout(request('/api/checkout'))).status, 409);
  const limited = setup({ '_checkoutUsage/user-1': { minute: 3, count: 10 } });
  assert.equal((await limited.handlers.checkout(request('/api/checkout'))).status, 429);
  assert.equal(limited.calls.checkout.length + premium.calls.checkout.length, 0);
});

test('webhooks require a valid signature over the exact raw request bytes', async () => {
  const s = setup();
  assert.equal((await s.handlers.webhook(request('/api/stripe-webhook'))).status, 400);
  const unrelated = event('evt_unrelated', 1, 'account.updated');
  assert.equal((await s.handlers.webhook(signed(unrelated))).status, 200);
  assert.equal((await s.handlers.webhook(signed(unrelated, ' '))).status, 400);
  assert.equal(s.records.size, 0);
});

test('signed subscription updates are idempotent and older events cannot overwrite newer state', async () => {
  const s = setup();
  assert.equal((await s.handlers.webhook(signed(event('evt_active', 20)))).status, 200);
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'active');
  s.state.subscription = { ...s.state.subscription, status: 'canceled' };
  await s.handlers.webhook(signed(event('evt_active', 20)));
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'active');
  await s.handlers.webhook(signed(event('evt_old', 19)));
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'active');
  await s.handlers.webhook(signed(event('evt_canceled', 21, 'customer.subscription.deleted')));
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'canceled');
});

test('an old subscription cannot remove a newer subscription entitlement', async () => {
  const s = setup({ 'users/user-1': { stripeSubscriptionId: 'sub_new', stripeSubscriptionCreated: 100, subscriptionStatus: 'active' } });
  s.state.subscription.status = 'canceled';
  await s.handlers.webhook(signed(event('evt_old_subscription', 999)));
  assert.equal(s.records.get('users/user-1').stripeSubscriptionId, 'sub_new');
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'active');
});

test('database failures do not acknowledge a valid webhook as successful', async () => {
  const s = setup();
  s.deps.db = () => { throw new Error('private-database-detail'); };
  const response = await s.handlers.webhook(signed(event('evt_retry', 1)));
  assert.equal(response.status, 500);
  assert.equal((await response.text()).includes('private-database-detail'), false);
});

test('missing server configuration fails closed without exposing values', async () => {
  const s = setup();
  s.deps.secret = () => { throw new RequestError('unavailable', 'Service is not configured.'); };
  const response = await s.handlers.gemini(request('/api/gemini', diary));
  assert.equal(response.status, 503);
  assert.equal(s.calls.provider.length, 0);
  assert.equal(s.records.size, 0);
});

test('Vercel entrypoints route requests to the protected handlers', async () => {
  for (const route of ['gemini', 'checkout', 'stripe-webhook']) {
    const { default: entry } = await import('../.server-build/api/' + route + '.js');
    assert.equal((await entry.fetch(request('/api/' + route, {}, {}, 'GET'))).status, 405);
  }
});

test('Firebase credentials for a different project are rejected', async () => {
  const oldProject = process.env.FIREBASE_PROJECT_ID;
  const oldAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  try {
    process.env.FIREBASE_PROJECT_ID = 'expected-project';
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'other-project', client_email: 'test', private_key: 'test' });
    assert.throws(() => runtime.db(), { code: 'unavailable' });
  } finally {
    if (oldProject === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = oldProject;
    if (oldAccount === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON; else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = oldAccount;
  }
});

for (const type of ['invoice.paid', 'invoice.payment_succeeded', 'invoice.payment_failed']) {
  for (const expanded of [false, true]) {
    test(type + ' resolves current invoice parent references' + (expanded ? ' when expanded' : ''), async () => {
      const s = setup();
      if (type === 'invoice.payment_failed') s.state.subscription.status = 'past_due';
      const invoiceEvent = {
        ...event('evt_invoice', 30, type),
        data: { object: {
          id: 'in_test',
          parent: {
            type: 'subscription_details',
            subscription_details: { subscription: expanded ? { id: 'sub_test' } : 'sub_test' },
          },
        } },
      };
      assert.equal((await s.handlers.webhook(signed(invoiceEvent))).status, 200);
      assert.deepEqual(s.calls.subscriptions, ['sub_test']);
      assert.equal(s.records.get('users/user-1').subscriptionStatus, s.state.subscription.status);
      assert.ok(s.records.has('_stripeEvents/evt_invoice'));
    });
  }
}

test('legacy invoice references still update subscriptions', async () => {
  const s = setup();
  const invoiceEvent = {
    ...event('evt_legacy_invoice', 30, 'invoice.payment_succeeded'),
    data: { object: { id: 'in_legacy', subscription: 'sub_test' } },
  };
  assert.equal((await s.handlers.webhook(signed(invoiceEvent))).status, 200);
  assert.deepEqual(s.calls.subscriptions, ['sub_test']);
  assert.equal(s.records.get('users/user-1').subscriptionStatus, 'active');
});

test('invoices without a subscription do not create entitlements', async () => {
  const s = setup();
  for (const parent of [null, { type: 'quote_details', quote_details: { quote: 'qt_test' } }]) {
    const invoiceEvent = {
      ...event('evt_unrelated_invoice', 30, 'invoice.paid'),
      data: { object: { id: 'in_unrelated', parent } },
    };
    assert.equal((await s.handlers.webhook(signed(invoiceEvent))).status, 200);
  }
  assert.equal(s.calls.subscriptions.length, 0);
  assert.equal(s.records.size, 0);
});

test('live Gemini returns a complete breakfast analysis', { skip: process.env.RUN_GEMINI_SMOKE !== '1' }, async () => {
  const { readFile } = await import('node:fs/promises');
  const { default: ts } = await import('typescript');
  const source = await readFile(new URL('../src/domain/bioavailability/engine.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const { buildBioavailabilityPrompt } = await import('data:text/javascript,' + encodeURIComponent(js));
  const s = setup({ 'users/user-1': { subscriptionStatus: 'active' } });
  const originalSecret = s.deps.secret;
  s.deps.secret = name => name === 'GEMINI_API_KEY' ? process.env.GEMINI_API_KEY : originalSecret(name);
  s.deps.fetch = globalThis.fetch;
  const input = {
    operation: 'diary',
    contents: buildBioavailabilityPrompt([
      { name: 'Eggs', meal: 'Breakfast', calories: 144, protein: 12, carbs: 1, fat: 10, displayQuantity: 2, displayUnit: 'eggs' },
      { name: 'Oatmeal', meal: 'Breakfast', calories: 150, protein: 5, carbs: 27, fat: 3, displayQuantity: 40, displayUnit: 'g' },
    ], 'Breakfast'),
    schema: {
      type: 'OBJECT',
      properties: {
        bioavailabilityScore: { type: 'NUMBER' }, summary: { type: 'STRING' }, color: { type: 'STRING' },
        absorptionNotes: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          mealName: { type: 'STRING' }, impact: { type: 'STRING', enum: ['positive', 'negative', 'warning'] }, text: { type: 'STRING' },
        }, required: ['mealName', 'impact', 'text'] } },
      },
      required: ['bioavailabilityScore', 'summary', 'absorptionNotes', 'color'],
    },
  };
  const response = await s.handlers.gemini(request('/api/gemini', input));
  assert.equal(response.status, 200, 'Live Gemini analysis failed; inspect sanitized provider diagnostics');
  const result = JSON.parse((await response.json()).text);
  assert.equal(typeof result.summary, 'string');
  assert.equal(typeof result.bioavailabilityScore, 'number');
  assert.ok(Array.isArray(result.absorptionNotes));
});

test('temporary Gemini failure retries once and charges one analysis', async () => {
  const s = setup();
  const success = s.deps.fetch;
  let attempts = 0;
  s.deps.fetch = async (...args) => ++attempts === 1 ? new Response('', { status: 503 }) : success(...args);
  const response = await s.handlers.gemini(request('/api/gemini', diary));
  assert.equal(response.status, 200);
  assert.equal(attempts, 2);
  assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 1);
  assert.equal(s.records.get('_aiUsage/user-1').minuteCount, 1);
});

test('Gemini token truncation retries with more room and excludes thought text', async () => {
  const s = setup();
  const configs = [];
  s.deps.fetch = async (_url, init) => {
    configs.push(JSON.parse(init.body).generationConfig);
    return configs.length === 1
      ? Response.json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"summary":"partial"}' }] } }] })
      : Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
          { thought: true, text: 'private reasoning' }, { text: '{"summary":"complete"}' },
        ] } }] });
  };
  const response = await s.handlers.gemini(request('/api/gemini', diary));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { text: '{"summary":"complete"}' });
  assert.deepEqual(configs.map(c => c.maxOutputTokens), [4096, 8192]);
});

test('permanent Gemini failures and safety stops are not retried', async () => {
  for (const providerResponse of [
    () => new Response('private-provider-detail', { status: 400 }),
    () => new Response('private-provider-detail', { status: 403 }),
    () => Response.json({ candidates: [{ finishReason: 'SAFETY' }] }),
  ]) {
    const s = setup();
    let attempts = 0;
    s.deps.fetch = async () => { attempts++; return providerResponse(); };
    const response = await s.handlers.gemini(request('/api/gemini', diary));
    assert.equal(response.status, 503);
    assert.equal(attempts, 1);
    assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 0);
    assert.equal((await response.text()).includes('private-provider-detail'), false);
  }
});

test('exhausted Gemini retries restore the free allowance once', async () => {
  for (const providerResponse of [
    () => new Response('', { status: 429 }),
    () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"summary":' }] } }] }),
  ]) {
    const s = setup();
    let attempts = 0;
    s.deps.fetch = async () => { attempts++; return providerResponse(); };
    assert.equal((await s.handlers.gemini(request('/api/gemini', diary))).status, 503);
    assert.equal(attempts, 2);
    assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 0);
    assert.equal(s.records.get('_aiUsage/user-1').minuteCount, 1);
  }
});

test('Gemini does not retry past the shared request deadline', async () => {
  const s = setup();
  let now = 0;
  let attempts = 0;
  s.deps.now = () => now;
  s.deps.fetch = async () => { attempts++; now = 50000; throw new DOMException('Timed out', 'TimeoutError'); };
  assert.equal((await s.handlers.gemini(request('/api/gemini', diary))).status, 503);
  assert.equal(attempts, 1);
  assert.equal(s.records.get('_aiUsage/user-1').freeAnalyses, 0);
});
