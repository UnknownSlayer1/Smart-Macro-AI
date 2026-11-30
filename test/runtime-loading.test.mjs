import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('API startup and JWKS key loading work without synchronous ESM interop', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import { generateKeyPairSync } from 'node:crypto';
    for (const name of ['gemini', 'checkout', 'stripe-webhook']) {
      const { default: handler } = await import('./.server-build/api/' + name + '.js');
      const response = await handler.fetch(new Request('https://smart-macro-ai-v1.vercel.app/api/' + name));
      assert.equal(response.status, 405);
    }
    const require = createRequire(import.meta.url);
    const adminRequire = createRequire(require.resolve('firebase-admin/app'));
    const jwksRsa = adminRequire('jwks-rsa');
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'offline-test', alg: 'RS256', use: 'sig' };
    const client = jwksRsa({
      jwksUri: 'https://example.invalid/.well-known/jwks.json',
      getKeysInterceptor: async () => [jwk],
    });
    const key = await client.getSigningKey('offline-test');
    assert.equal(key.getPublicKey().trim(), publicKey.export({ format: 'pem', type: 'spki' }).trim());
  `;
  const output = execFileSync(process.execPath, [
    '--no-experimental-require-module', '--input-type=module', '-e', script,
  ], { cwd: new URL('../', import.meta.url), encoding: 'utf8', timeout: 30000 });
  assert.equal(output, '');
});
