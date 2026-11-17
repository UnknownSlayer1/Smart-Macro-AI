import type Stripe from 'stripe';
import { dependencies, type Dependencies } from './runtime.js';
import { validateAIRequest, nextUsage, premium, RequestError } from './security.js';
import { authorize, failure, json, onlyPost, readBody, readJSON } from './http.js';

export function createHandlers(deps: Dependencies = dependencies) {
  async function gemini(request: Request): Promise<Response> {
    const methodError = onlyPost(request);
    if (methodError) return methodError;
    const startedAt = deps.now();
    try {
      const { uid } = await authorize(request, deps);
      const input = validateAIRequest(await readJSON(request, 3000000));
      const apiKey = deps.secret('GEMINI_API_KEY');
      const model = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
      if (!/^[a-zA-Z0-9.-]+$/.test(model)) throw new RequestError('unavailable', 'AI is temporarily unavailable.');
      const db = deps.db();
      const usageRef = db.collection('_aiUsage').doc(uid);
      let usedFree = false;
      await db.runTransaction(async transaction => {
        const [usageDoc, userDoc] = await Promise.all([transaction.get(usageRef), transaction.get(db.collection('users').doc(uid))]);
        const isPremium = premium(userDoc.data()?.subscriptionStatus);
        usedFree = input.operation === 'diary' && !isPremium;
        transaction.set(usageRef, nextUsage(usageDoc.data() || {}, input.operation, isPremium, deps.now()));
      });
      try {
        // Keep both attempts within the function's 60 second limit.
        for (let attempt = 0; attempt < 2; attempt++) {
          let stage = 'request';
          let providerStatus: number | undefined;
          let finishReason: string | undefined;
          try {
            const remaining = 50000 - (deps.now() - startedAt);
            if (remaining <= 0) throw new Error('Analysis deadline exceeded');
            const response = await deps.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                contents: typeof input.contents === 'string' ? [{ parts: [{ text: input.contents }] }] : [input.contents],
                generationConfig: {
                  responseMimeType: 'application/json', responseSchema: input.schema,
                  maxOutputTokens: attempt === 0 ? 4096 : 8192,
                },
              }),
              signal: AbortSignal.timeout(Math.min(attempt === 0 ? 30000 : 50000, remaining)),
            });
            providerStatus = response.status;
            stage = 'provider_http';
            if (!response.ok) throw new Error('Provider request failed');
            stage = 'response_json';
            const result = await response.json() as {
              candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
            };
            const candidate = result.candidates?.[0];
            finishReason = candidate?.finishReason;
            stage = 'incomplete_response';
            if (finishReason && finishReason !== 'STOP') throw new Error('Incomplete provider response');
            const text = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('');
            stage = 'empty_response';
            if (!text) throw new Error('Empty provider response');
            stage = 'invalid_json';
            JSON.parse(text);
            return json({ text });
          } catch (error) {
            // Never log keys, prompts, food entries, or provider response bodies.
            console.error('Gemini analysis failed', {
              model, operation: input.operation, attempt: attempt + 1, stage, status: providerStatus,
              finishReason: finishReason && /^[A-Z_]{1,40}$/.test(finishReason) ? finishReason : undefined,
              errorType: error instanceof Error && ['TimeoutError', 'AbortError', 'SyntaxError'].includes(error.name) ? error.name : 'Error',
            });
            const retryable = stage === 'request'
              || (stage === 'provider_http' && [429, 500, 502, 503, 504].includes(providerStatus || 0))
              || stage === 'response_json' || stage === 'invalid_json'
              || (stage === 'empty_response' && (!finishReason || finishReason === 'STOP'))
              || (stage === 'incomplete_response' && finishReason === 'MAX_TOKENS');
            if (attempt === 0 && retryable && deps.now() - startedAt < 48500) {
              await new Promise(resolve => setTimeout(resolve, 250));
              continue;
            }
            throw error;
          }
        }
        throw new Error('No complete provider response');
      } catch {
        if (usedFree) {
          await db.runTransaction(async transaction => {
            const usage = (await transaction.get(usageRef)).data() || {};
            transaction.set(usageRef, { freeAnalyses: Math.max(0, Number(usage.freeAnalyses || 0) - 1) }, { merge: true });
          }).catch(() => console.error('Could not restore the free analysis allowance'));
        }
        throw new RequestError('unavailable', 'The analysis could not be completed. Please try again.');
      }
    } catch (error) { return failure(error); }
  }

  async function checkout(request: Request): Promise<Response> {
    const methodError = onlyPost(request);
    if (methodError) return methodError;
    try {
      const { uid, origin } = await authorize(request, deps);
      // Client UID, prices and redirect URLs are never used.
      await readJSON(request, 2048);
      const stripe = deps.stripe();
      const priceId = deps.secret('STRIPE_PRICE_ID');
      if (!/^price_[A-Za-z0-9]+$/.test(priceId)) throw new RequestError('unavailable', 'Checkout is not configured yet.');
      const db = deps.db();
      const profile = await db.runTransaction(async transaction => {
        const userRef = db.collection('users').doc(uid);
        const usageRef = db.collection('_checkoutUsage').doc(uid);
        const [userDoc, usageDoc] = await Promise.all([transaction.get(userRef), transaction.get(usageRef)]);
        const user = userDoc.data();
        if (premium(user?.subscriptionStatus)) throw new RequestError('already-exists', 'You already have Premium. Refresh this page.');
        const minute = Math.floor(deps.now() / 60000);
        const usage = usageDoc.data();
        const count = usage?.minute === minute ? Number(usage.count || 0) : 0;
        if (count >= 10) throw new RequestError('resource-exhausted', 'Please wait before trying checkout again.');
        transaction.set(usageRef, { minute, count: count + 1 });
        return user;
      });
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'], mode: 'subscription',
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${origin}/?success=true`,
        cancel_url: `${origin}/?canceled=true`,
        client_reference_id: uid,
        metadata: { firebaseUID: uid },
        subscription_data: { metadata: { firebaseUID: uid } },
        ...(profile?.stripeCustomerId ? { customer: String(profile.stripeCustomerId) } : {}),
      }, { idempotencyKey: `checkout:${uid}:${priceId}:${encodeURIComponent(origin)}:${Math.floor(deps.now() / 300000)}` });
      if (!session.url) throw new Error('Missing checkout URL');
      return json({ id: session.id, url: session.url });
    } catch (error) { return failure(error); }
  }

  async function webhook(request: Request): Promise<Response> {
    const methodError = onlyPost(request);
    if (methodError) return methodError;
    const signature = request.headers.get('stripe-signature');
    if (!signature) return json({ error: { message: 'Missing signature.' } }, 400);
    let stripe: Stripe;
    let event: Stripe.Event;
    try {
      stripe = deps.stripe();
      const secret = deps.secret('STRIPE_WEBHOOK_SECRET');
      const rawBody = await readBody(request, 1000000);
      try { event = stripe.webhooks.constructEvent(rawBody, signature, secret); }
      catch { return json({ error: { message: 'Invalid webhook signature.' } }, 400); }
    } catch (error) { return failure(error); }
    try {
      let subscriptionId: string | null = null;
      let checkoutUid: string | null = null;
      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        const session = event.data.object as Stripe.Checkout.Session;
        subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id || null;
        checkoutUid = session.client_reference_id;
      } else if (['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
        subscriptionId = (event.data.object as Stripe.Subscription).id;
      } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded' || event.type === 'invoice.payment_failed') {
        // Stripe moved the subscription reference under parent in API 2025-03-31.
        // Webhook versions are independent of the server client's pinned API version.
        const invoice = event.data.object as Stripe.Invoice & {
          parent?: {
            type?: string;
            subscription_details?: { subscription?: string | { id: string } | null } | null;
          } | null;
        };
        const reference = invoice.parent?.type === 'subscription_details'
          ? invoice.parent.subscription_details?.subscription
          : invoice.subscription;
        subscriptionId = typeof reference === 'string' ? reference : reference?.id || null;
      }
      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const uid = subscription.metadata.firebaseUID || checkoutUid;
        if (!uid || uid.includes('/') || uid.length > 128) throw new Error('Missing user mapping');
        const db = deps.db();
        const userRef = db.collection('users').doc(uid);
        const eventRef = db.collection('_stripeEvents').doc(event.id);
        await db.runTransaction(async transaction => {
          const [userDoc, eventDoc] = await Promise.all([transaction.get(userRef), transaction.get(eventRef)]);
          if (eventDoc.exists) return;
          const previous = userDoc.data() || {};
          const oldSubscription = previous.stripeSubscriptionId && previous.stripeSubscriptionId !== subscription.id
            && Number(previous.stripeSubscriptionCreated || 0) >= subscription.created;
          if (!oldSubscription && Number(previous.stripeEventCreated || 0) <= event.created) {
            transaction.set(userRef, {
              stripeCustomerId: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id,
              stripeSubscriptionId: subscription.id, stripeSubscriptionCreated: subscription.created,
              subscriptionStatus: subscription.status, stripeEventCreated: event.created,
              updatedAt: deps.timestamp(),
            }, { merge: true });
          }
          transaction.set(eventRef, { processedAt: deps.timestamp() });
        });
      }
      return json({ received: true });
    } catch {
      console.error('Stripe webhook processing failed', { eventId: event.id });
      return json({ error: { message: 'Webhook processing failed. Please retry.' } }, 500);
    }
  }

  return { gemini, checkout, webhook };
}
