import path, { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig(({ mode }) => {
  const envDir = resolve(__dirname);
  const env = loadEnv(mode, envDir, '');

  console.log('Vite env check:', {
    VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY ? 'present' : 'missing',
    VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN ? 'present' : 'missing',
    VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID ? 'present' : 'missing',
    VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID ? 'present' : 'missing',
  });
  return {
    // Use root base so Vercel serves public assets at '/'
    base: '/',
    envDir,
    envPrefix: ['VITE_FIREBASE_', 'VITE_USDA_API_KEY', 'VITE_USE_FIREBASE_EMULATORS'],
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
