import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from 'vite';
const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
let scanned = 0;
function scan(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) { scan(path); continue; }
    if (!/\.(js|html|map)$/.test(item.name)) continue;
    scanned++;
    const text = readFileSync(path, 'utf8');
    const knownSecrets = ['GEMINI_API_KEY', 'VITE_GEMINI_API_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'FIREBASE_SERVICE_ACCOUNT_JSON']
      .map(name => env[name]).filter(value => value && value.length > 15);
    const googleKeys = text.match(/AIza[0-9A-Za-z_-]{35}/g) || [];
    if (knownSecrets.some(value => text.includes(value)) ||
        googleKeys.some(value => value !== env.VITE_FIREBASE_API_KEY) ||
        /(?:sk_(?:test|live)_|whsec_)[A-Za-z0-9]{12,}/.test(text) ||
        text.includes('generativelanguage.googleapis.com') || text.includes('VITE_GEMINI_API_KEY') ||
        text.includes('BEGIN PRIVATE KEY') || text.includes('FIREBASE_SERVICE_ACCOUNT_JSON')) {
      throw new Error('Private API material found in browser output: ' + path);
    }
  }
}
scan('dist');
console.log('Browser secret check passed for ' + scanned + ' files.');
