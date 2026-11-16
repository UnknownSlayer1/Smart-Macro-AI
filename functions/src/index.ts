import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import Stripe from 'stripe';
import { requireAllowedOrigin, validateAIRequest, nextUsage, premium, RequestError } from './security';

admin.initializeApp();
const db = admin.firestore();
function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error('Missing server configuration', { name });
    throw new functions.https.HttpsError('failed-precondition', 'This service is temporarily unavailable. Please try again later.');
  }
  return value;
}
function stripeClient() {
  return new Stripe(required('STRIPE_SECRET_KEY'), { apiVersion: '2024-04-10', timeout: 20000 });
}
function authorize(context: functions.https.CallableContext) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Please sign in again.');
  try {
    return { uid: context.auth.uid, origin: requireAllowedOrigin(context.rawRequest.headers.origin) };
  } catch (error) {
    if (error instanceof RequestError) throw new functions.https.HttpsError(error.code, error.message);
    throw error;
  }
}

// Secrets are injected only into the backend process. No VITE_ key is used.
export const generateNutritionContent = functions.runWith({
  secrets: ['GEMINI_API_KEY'], timeoutSeconds: 60, maxInstances: 3,
}).https.onCall(async (data, context) => {
  const { uid } = authorize(context);
  let input;
  try { input = validateAIRequest(data); }
  catch (error) {
    if (error instanceof RequestError) throw new functions.https.HttpsError(error.code, error.message);
    throw error;
  }
  const apiKey = required('GEMINI_API_KEY');
  const model = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
  if (!/^[a-zA-Z0-9.-]+$/.test(model)) throw new functions.https.HttpsError('failed-precondition', 'AI is temporarily unavailable.');
  const usageRef = db.collection('_aiUsage').doc(uid);
  let usedFree = false;
  try {
    await db.runTransaction(async transaction => {
      const [usageDoc, userDoc] = await Promise.all([transaction.get(usageRef), transaction.get(db.collection('users').doc(uid))]);
      const isPremium = premium(userDoc.data()?.subscriptionStatus);
      usedFree = input.operation === 'diary' && !isPremium;
      transaction.set(usageRef, nextUsage(usageDoc.data() || {}, input.operation, isPremium));
    });
  } catch (error) {
    if (error instanceof RequestError) throw new functions.https.HttpsError(error.code, error.message);
    throw new functions.https.HttpsError('unavailable', 'Unable to check your analysis allowance. Please try again.');
  }
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: typeof input.contents === 'string' ? [{ parts: [{ text: input.contents }] }] : [input.contents],
        generationConfig: { responseMimeType: 'application/json', responseSchema: input.schema, maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) {
      console.error('Gemini request failed', { status: response.status });
      throw new Error('Provider request failed');
    }
    const result = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = result.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('');
    if (!text) throw new Error('Empty provider response');
    JSON.parse(text);
    return { text };
  } catch {
    if (usedFree) {
      await db.runTransaction(async transaction => {
        const usage = (await transaction.get(usageRef)).data() || {};
        transaction.set(usageRef, { freeAnalyses: Math.max(0, Number(usage.freeAnalyses || 0) - 1) }, { merge: true });
      }).catch(() => console.error('Could not restore the free analysis allowance'));
    }
    throw new functions.https.HttpsError('unavailable', 'The analysis could not be completed. Please try again.');
  }
});

export const createStripeCheckoutSession = functions.runWith({
  secrets: ['STRIPE_SECRET_KEY'], maxInstances: 3,
}).https.onCall(async (_data, context) => {
  const { uid, origin } = authorize(context);
  const stripe = stripeClient();
  const priceId = required('STRIPE_PRICE_ID');
  const profile = (await db.collection('users').doc(uid).get()).data();
  if (premium(profile?.subscriptionStatus)) throw new functions.https.HttpsError('already-exists', 'You already have Premium. Refresh this page.');
  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'], mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/?success=true`,
      cancel_url: `${origin}/?canceled=true`,
      client_reference_id: uid,
      metadata: { firebaseUID: uid },
      subscription_data: { metadata: { firebaseUID: uid } },
      ...(profile?.stripeCustomerId ? { customer: String(profile.stripeCustomerId) } : {}),
    }, { idempotencyKey: `checkout:${uid}:${priceId}:${encodeURIComponent(origin)}:${Math.floor(Date.now() / 300000)}` });
    if (!session.url) throw new Error('Missing checkout URL');
    return { id: session.id, url: session.url };
  } catch {
    console.error('Stripe Checkout request failed');
    throw new functions.https.HttpsError('unavailable', 'Checkout is temporarily unavailable. Please try again later.');
  }
});

export const stripeWebhook = functions.runWith({
  secrets: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'], maxInstances: 3,
}).https.onRequest(async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Use POST.'); return; }
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string') { res.status(400).send('Missing signature.'); return; }
  let stripe: Stripe;
  let webhookSecret: string;
  try { stripe = stripeClient(); webhookSecret = required('STRIPE_WEBHOOK_SECRET'); }
  catch { res.status(503).send('Webhook is not configured.'); return; }
  let event: Stripe.Event;
  try { event = stripe.webhooks.constructEvent(req.rawBody, signature, webhookSecret); }
  catch { res.status(400).send('Invalid webhook signature.'); return; }
  try {
    let subscriptionId: string | null = null;
    let checkoutUid: string | null = null;
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as Stripe.Checkout.Session;
      subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id || null;
      checkoutUid = session.client_reference_id;
    } else if (['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
      subscriptionId = (event.data.object as Stripe.Subscription).id;
    } else if (event.type === 'invoice.payment_succeeded' || event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;
      subscriptionId = typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id || null;
    }
    if (subscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const uid = subscription.metadata.firebaseUID || checkoutUid;
      if (!uid || uid.includes('/') || uid.length > 128) throw new Error('Missing user mapping');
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
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
        }
        transaction.set(eventRef, { processedAt: admin.firestore.FieldValue.serverTimestamp() });
      });
    }
    res.status(200).send({ received: true });
  } catch {
    console.error('Stripe webhook processing failed', { eventId: event.id });
    res.status(500).send('Webhook processing failed. Please retry.');
  }
});
