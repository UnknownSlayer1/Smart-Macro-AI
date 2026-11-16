import { RequestError, requireAllowedOrigin } from './security.js';
import type { Dependencies } from './runtime.js';

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers,
  } });
}

export function failure(error: unknown) {
  if (error instanceof RequestError) {
    const status = { 'unauthenticated': 401, 'permission-denied': 403, 'invalid-argument': 400,
      'resource-exhausted': 429, 'unavailable': 503, 'already-exists': 409 }[error.code];
    return json({ error: { code: error.code, message: error.message } }, status);
  }
  console.error('API request failed');
  return json({ error: { code: 'unavailable', message: 'This service is temporarily unavailable. Please try again.' } }, 503);
}

export async function authorize(request: Request, deps: Dependencies) {
  const origin = requireAllowedOrigin(request.headers.get('origin'));
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.length > 8192) throw new RequestError('unauthenticated', 'Please sign in again.');
  const user = await deps.verifyToken(token);
  if (!user.uid || user.uid.includes('/') || user.uid.length > 128) {
    throw new RequestError('unauthenticated', 'Please sign in again.');
  }
  return { uid: user.uid, origin };
}

// Bound streamed bodies, including requests without Content-Length.
export async function readBody(request: Request, limit: number): Promise<Buffer> {
  const length = Number(request.headers.get('content-length'));
  if (length > limit) throw new RequestError('invalid-argument', 'Request is too large.');
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new RequestError('invalid-argument', 'Request is too large.');
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}

export async function readJSON(request: Request, limit: number) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('invalid-argument', 'Use an application/json request.');
  }
  const body = await readBody(request, limit);
  try { return JSON.parse(body.toString('utf8')); }
  catch { throw new RequestError('invalid-argument', 'Invalid JSON request.'); }
}

export function onlyPost(request: Request): Response | undefined {
  if (request.method !== 'POST') return json({ error: { code: 'method-not-allowed', message: 'Use POST.' } }, 405, { Allow: 'POST' });
}
