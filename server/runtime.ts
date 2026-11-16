import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import Stripe from 'stripe';
import { RequestError } from './security.js';

export function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error('Missing server configuration', { name });
    throw new RequestError('unavailable', 'This service is not configured yet. Please try again later.');
  }
  return value;
}

function firebaseApp() {
  const existing = getApps().find(app => app.name === 'smartmacro-server');
  if (existing) return existing;
  const projectId = required('FIREBASE_PROJECT_ID');
  let account;
  try {
    account = JSON.parse(required('FIREBASE_SERVICE_ACCOUNT_JSON'));
    if (account.project_id !== projectId || !account.client_email || !account.private_key) throw new Error();
    return initializeApp({
      projectId,
      credential: cert({
        projectId,
        clientEmail: account.client_email,
        privateKey: account.private_key.replace(/\\n/g, '\n'),
      }),
    }, 'smartmacro-server');
  } catch {
    console.error('Invalid Firebase server configuration');
    throw new RequestError('unavailable', 'This service is not configured yet. Please try again later.');
  }
}

export const dependencies = {
  db: () => getFirestore(firebaseApp()),
  verifyToken: async (token: string) => {
    // Initialize outside the catch: configuration failures are not bad user tokens.
    const auth = getAuth(firebaseApp());
    try { return await auth.verifyIdToken(token, true); }
    catch (error) {
      const code = (error as { code?: string }).code;
      if (code && ['auth/id-token-expired', 'auth/id-token-revoked', 'auth/invalid-id-token',
        'auth/argument-error', 'auth/user-disabled', 'auth/user-not-found'].includes(code)) {
        throw new RequestError('unauthenticated', 'Please sign in again.');
      }
      console.error('Firebase token verification failed');
      throw new RequestError('unavailable', 'Unable to verify your sign in. Please try again.');
    }
  },
  stripe: () => new Stripe(required('STRIPE_SECRET_KEY'), { apiVersion: '2024-04-10', timeout: 20000, maxNetworkRetries: 1 }),
  secret: required,
  fetch: (url: string, init: RequestInit) => fetch(url, init),
  timestamp: () => FieldValue.serverTimestamp(),
  now: () => Date.now(),
};

export type Dependencies = typeof dependencies;
