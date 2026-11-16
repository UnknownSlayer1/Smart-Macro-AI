# Smart Macro AI

Precision nutrition tracking. Log meals, track macros and micronutrients against your own targets, and get Gemini AI analysis of your day or a single meal.

Live app: https://smart-macro-ai-v1.vercel.app/

## Features

- Food diary by meal: breakfast, lunch, dinner, and snacks, with add, edit, and remove, plus date navigation
- Daily macro targets you can customize, with a nutrition summary and top food sources for each macro
- Gemini AI analysis for a full day or a single meal, and detailed micronutrient reports
- Accounts with Firebase Auth, and per-user diary and targets synced to Cloud Firestore, so your data follows you across devices
- Dark mode
- Premium: free accounts get 3 AI analyses; Premium unlocks unlimited AI insights and full micronutrient reports, with checkout via Stripe

## Tech stack

- React 19, TypeScript, Vite, Tailwind CSS
- Firebase Auth, Cloud Firestore, Cloud Functions
- Google Gemini API for nutrition analysis
- Stripe for Premium checkout

## Data model

- `users/{uid}` holds daily targets and subscription status
- `users/{uid}/diary/{YYYY-MM-DD}` holds that day's entries

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env.local` and add your public Firebase web configuration. Gemini and Stripe secrets belong only in Firebase Secret Manager.
3. `npm run dev`
4. `npm run build` tests the backend, builds the frontend and checks browser output for secrets.

See [DEPLOYMENT.md](DEPLOYMENT.md) to configure secrets and deploy the Firebase backend before releasing the frontend.
