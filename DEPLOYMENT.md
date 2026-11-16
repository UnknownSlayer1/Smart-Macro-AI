# Activate the security and checkout fixes

Production frontend: https://smart-macro-ai-v1.vercel.app/
Firebase project: smart-macro-ai
Source baseline: main at 2183b4be5e7ed67ba1681ba5d6ebe41c410824c9

The frontend remains on Vercel and the backend remains on Firebase Functions.
Deploy the backend and rules before releasing this frontend.

1. Enable Blaze for the smart-macro-ai Firebase project. This links a billing account and allows usage charges. Set a budget alert; alerts are not a hard spending cap.
2. Replace the exposed Gemini API key and the Stripe secret/webhook signing secret previously committed in functions/.env. Removing that file does not remove old Git history or invalidate its values. The committed Stripe secret was a test key; use a matching Stripe test price during verification, then matching live credentials and price when accepting real payments.
3. From the project directory, set the new backend secrets interactively:

   ```powershell
   firebase functions:secrets:set GEMINI_API_KEY --project smart-macro-ai
   firebase functions:secrets:set STRIPE_SECRET_KEY --project smart-macro-ai
   firebase functions:secrets:set STRIPE_WEBHOOK_SECRET --project smart-macro-ai
   ```

   Enter secrets at the prompts. Do not put them in chat, GitHub, or VITE_ variables. Restrict the new Gemini key to the Generative Language API. HTTP website restrictions are for browser keys and will block this server call; the callable function enforces the website and authentication checks.
4. Copy functions/.env.example to functions/.env.smart-macro-ai and set STRIPE_PRICE_ID. Use a recurring Stripe Price from the same mode/account as the secret. GEMINI_MODEL is configurable; the default preserves the app's existing model.
5. Review and publish firestore.rules before enabling the callable functions. These rules retain each user's profile and diary access while reserving subscription fields and usage counters for the backend. Compare any additional rules already in the console before replacing them.
6. Install, test and deploy:

   ```powershell
   npm ci
   npm --prefix functions ci
   npm --prefix functions test
   firebase deploy --only firestore:rules,functions --project smart-macro-ai
   ```

7. In Stripe, register the deployed stripeWebhook HTTPS URL shown by Firebase. Use webhook API version 2024-04-10, matching the Stripe SDK. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.payment_succeeded and invoice.payment_failed. Set that endpoint's signing secret through Secret Manager and redeploy stripeWebhook.
8. In Vercel, remove VITE_GEMINI_API_KEY. Keep Firebase's public web configuration. Build and release this frontend only after the backend is ready. Revoke the old Gemini key and the exposed Stripe credentials after replacements are active.
9. Verify a signed in user can analyze a food log, localhost and the production domain work, unapproved origins fail, Stripe test checkout unlocks Premium, and cancellation revokes access. No real charge is needed for the test.

## Local development

npm run dev uses the deployed backend by default. For emulators, set VITE_USE_FIREBASE_EMULATORS=true, provide secrets in the ignored functions/.secret.local file, then run firebase emulators:start --only functions,firestore. The functions endpoint emulator is 127.0.0.1:5001. Browser diary storage still uses the configured Firebase project; use a separate development project if you need isolated data.

## Security boundaries

Origin restrictions limit browser callers; they are not authentication. Firebase ID tokens authenticate calls. Firestore transactions enforce three free diary analyses per account and a safety limit of 10 AI calls per minute and 200 per day. Failed provider requests restore the free analysis count. Premium reports require an active or trialing subscription.

Firebase's public web API key is expected in the browser. Gemini and Stripe secrets are not. A production build scans the output for accidental secret exposure.

Old frontend deployments and cached JavaScript can still contain the old Gemini key. Key rotation is required even after the new build passes.
