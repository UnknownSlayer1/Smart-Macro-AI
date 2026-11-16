# Smart Macro AI

Precision nutrition tracking with a food diary, macro targets, micronutrient reports and Gemini analysis.

Live app: https://smart-macro-ai-v1.vercel.app/

## Architecture

React, TypeScript and Vite run in the browser. Firebase Auth and Cloud Firestore store accounts and each user's data. Vercel Functions run Gemini analysis, Stripe Checkout and signed payment webhooks. Firebase Spark is supported; Firebase Functions and Blaze are not used.

Private Gemini, Stripe and Firebase Admin credentials belong only in Vercel's server environment. The public Firebase web API key identifies the project and is expected in browser code. Firestore rules enforce access to each user's records and protect billing fields.

## Development

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to ignored `.env.local` and configure a development Firebase project and Stripe test credentials. Do not commit the Firebase service account JSON.
3. Run `npx vercel dev --listen 3000` for both the frontend and API routes. `npm run dev` starts the Vite frontend only.
4. Run `npm test` for backend type checking and tests.
5. Run `npm run build` to test, build the frontend and scan browser output for private credentials.

Free accounts receive three diary analyses. AI requests also have minute and daily usage limits, including for Premium users. Billing status comes from verified Stripe webhooks.

See [DEPLOYMENT.md](DEPLOYMENT.md) for server credentials, Firestore rules, key rotation and release verification.
