# Deploy with Vercel and Firebase Spark

The frontend and all three backend endpoints deploy together on Vercel. Keep Firebase Spark for Authentication and Firestore within its quotas. No Firebase Cloud Functions deployment or Blaze upgrade is needed.

## 1. Replace exposed credentials

Replace the Gemini key previously embedded in browser JavaScript. Replace the Stripe secret and webhook signing secret previously tracked in `functions/.env`. Deleting the file does not invalidate credentials in old Git commits or deployments.

Use the replacement Gemini key only on the backend. Restrict it to the Generative Language API; browser HTTP referrer restrictions do not work for server requests.

## 2. Configure private Vercel variables

In the existing smart-macro-ai-v1 project's Environment Variables settings, set these without any `VITE_` prefix:

| Variable | Value |
| --- | --- |
| FIREBASE_PROJECT_ID | smart-macro-ai |
| FIREBASE_SERVICE_ACCOUNT_JSON | Entire JSON for a Firebase service account from that project |
| GEMINI_API_KEY | Replacement Gemini key |
| GEMINI_MODEL | A Gemini model enabled for that key; default gemini-3-flash-preview |
| STRIPE_SECRET_KEY | Replacement Stripe key |
| STRIPE_PRICE_ID | Recurring subscription price matching the Stripe key's test or live mode |
| STRIPE_WEBHOOK_SECRET | Signing secret for the new Vercel webhook destination |
| ALLOWED_WEB_ORIGINS | Optional comma separated exact preview or custom website origins |

Store private credentials as Secret variables. Preserve the existing public VITE_FIREBASE_* and VITE_USDA_API_KEY settings. Remove VITE_GEMINI_API_KEY once the new release is ready; never rename it and reuse the exposed value.

The Firebase service account lets Vercel verify sign ins and update protected billing and usage documents. Create it in Firebase Project settings > Service accounts or Google Cloud IAM. It needs Firestore access and permission to read Firebase Auth users (for disabled/revoked token checks). Prefer a dedicated account with Cloud Datastore User and Firebase Authentication Viewer roles rather than Owner or Editor. The configured project ID must match the JSON. Keep the downloaded key out of Git and chat.

Use separate development/preview credentials and preferably a separate Firebase project for testing. Production should have its own secrets. Allow each test hostname explicitly in ALLOWED_WEB_ORIGINS and Firebase Auth's authorized domains if needed. Never allow all *.vercel.app domains.

## 3. Publish Firestore rules

Review existing deployed rules for any unrelated collections before replacing them. Publish the checked in `firestore.rules` using Firebase's Rules editor or:

```sh
npx firebase-tools deploy --only firestore:rules --project smart-macro-ai
```

These rules keep each user's records private and prohibit browser writes to subscription/customer fields, _aiUsage, _checkoutUsage and _stripeEvents. Deploy them before testing or releasing the backend, because the backend trusts those protected records. Existing billing records should be verified against Stripe if clients could previously write them.

## 4. Configure Stripe's webhook

Create a destination in the same Stripe mode as STRIPE_SECRET_KEY:

`https://smart-macro-ai-v1.vercel.app/api/stripe-webhook`

Use API version **2024-04-10**, matching the pinned Stripe SDK, and select:

* checkout.session.completed
* checkout.session.async_payment_succeeded
* customer.subscription.created
* customer.subscription.updated
* customer.subscription.deleted
* invoice.payment_succeeded
* invoice.payment_failed

Save the destination's signing secret to STRIPE_WEBHOOK_SECRET on Vercel. The endpoint checks Stripe's signature against the original raw bytes. It does not require a browser origin or Firebase token. Do not put it behind authentication that blocks Stripe.

For preview testing, use a stable preview hostname and a separate Stripe test destination/signing secret. Do not send live Stripe events to a preview connected to a development database.

## 5. Test and release

```sh
npm ci
npm run build
```

The build compiles the backend, runs tests, builds Vite, and rejects private key material in browser output. Vercel automatically discovers api/gemini.ts, api/checkout.ts and api/stripe-webhook.ts. They use the Node runtime and a 60 second limit.

Before merging PR #1, verify a configured preview:

1. Sign in and run one Gemini analysis. Confirm a request to /api/gemini with a Firebase ID token, with no provider key in browser requests or assets.
2. Confirm a user cannot read another user's diary or change subscriptionStatus, stripeCustomerId or usage counters using the Firebase client.
3. Complete a Stripe **test** checkout. Confirm the signed webhook changes subscriptionStatus, the UI receives the update, and a cancellation removes Premium.
4. Check the endpoint's behavior for anonymous requests and invalid webhook signatures.
5. Merge only after those checks pass. Vercel deploys frontend and backend together. Check the production bundle and functions, then revoke any old keys still active and disable obsolete webhook destinations.

The automated tests use fake providers and an in-memory transactional database; they do not prove that live credentials, Stripe mode, Firebase roles or published database rules are correct.

Vercel's Hobby plan is for personal, noncommercial use. Selling subscriptions requires a Vercel plan that permits commercial use. Gemini usage and Stripe payment fees are separate from Firebase.

## Local development

Use `npx vercel dev --listen 3000` with private development credentials in ignored `.env.local`. API requests use relative URLs, so the browser and backend share the local origin. Vite alone does not serve the API routes. No Firebase Functions emulator is needed.

Approved browser origins by default: the production URL, localhost:3000, localhost:5173, 127.0.0.1:3000 and 127.0.0.1:5173. These checks supplement Firebase ID token verification and durable usage limits; Origin headers alone do not authenticate a caller.

Source references:
* https://vercel.com/docs/functions/functions-api-reference
* https://firebase.google.com/docs/admin/setup
* https://firebase.google.com/docs/firestore/security/get-started
* https://docs.stripe.com/webhooks/signature
