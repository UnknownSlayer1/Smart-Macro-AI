export type Operation = 'image' | 'diary' | 'micronutrients';
export class RequestError extends Error {
  code: 'permission-denied' | 'invalid-argument' | 'resource-exhausted' | 'unauthenticated' | 'unavailable' | 'already-exists';
  constructor(code: RequestError['code'], message: string) { super(message); this.code = code; }
}
export function requireAllowedOrigin(origin: unknown): string {
  // Preview origins must be explicitly listed; never trust arbitrary *.vercel.app.
  const allowed = new Set([
    'https://smart-macro-ai-v1.vercel.app',
    'http://localhost:3000', 'http://localhost:5173',
    'http://127.0.0.1:3000', 'http://127.0.0.1:5173',
    ...(process.env.ALLOWED_WEB_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  ]);
  if (typeof origin !== 'string' || !allowed.has(origin)) {
    throw new RequestError('permission-denied', 'This website is not allowed to use this service.');
  }
  return origin;
}
export function validateAIRequest(data: any): { operation: Operation; contents: unknown; schema: object } {
  const invalid = () => new RequestError('invalid-argument', 'Please provide a valid food log or image.');
  if (!data || !['image', 'diary', 'micronutrients'].includes(data.operation)) throw invalid();
  if (!data.schema || typeof data.schema !== 'object' || Array.isArray(data.schema) ||
      JSON.stringify(data.schema).length > 16000) throw invalid();
  if (data.operation === 'image') {
    const parts = data.contents?.parts;
    if (!Array.isArray(parts) || parts.length !== 2) throw invalid();
    const image = parts[0]?.inlineData;
    if (!image || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType) ||
        typeof image.data !== 'string' || image.data.length > 2800000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data) || image.data.length % 4 !== 0 ||
        typeof parts[1]?.text !== 'string' || parts[1].text.length > 2000) throw invalid();
    // Reconstruct the request so file URLs and other provider options cannot pass through.
    return { operation: 'image', schema: data.schema, contents: { parts: [
      { inlineData: { mimeType: image.mimeType, data: image.data } }, { text: parts[1].text },
    ] } };
  }
  if (typeof data.contents !== 'string' || !data.contents.trim() || data.contents.length > 60000) throw invalid();
  return { operation: data.operation, contents: data.contents, schema: data.schema };
}
export function premium(status: unknown): boolean { return status === 'active' || status === 'trialing'; }
export function nextUsage(usage: any, operation: Operation, isPremium: boolean, now = Date.now()) {
  if (operation === 'micronutrients' && !isPremium) throw new RequestError('permission-denied', 'Premium is required for this report.');
  const minute = Math.floor(now / 60000);
  const day = Math.floor(now / 86400000);
  const minuteCount = usage.minute === minute ? Number(usage.minuteCount || 0) : 0;
  const dayCount = usage.day === day ? Number(usage.dayCount || 0) : 0;
  const freeAnalyses = Number(usage.freeAnalyses || 0);
  const usesFreeAnalysis = operation === 'diary' && !isPremium;
  if (usesFreeAnalysis && freeAnalyses >= 3) throw new RequestError('resource-exhausted', 'You have used your three free analyses. Upgrade to continue.');
  if (minuteCount >= 10 || dayCount >= 200) throw new RequestError('resource-exhausted', 'Please wait before requesting another analysis.');
  return { minute, day, minuteCount: minuteCount + 1, dayCount: dayCount + 1, freeAnalyses: freeAnalyses + (usesFreeAnalysis ? 1 : 0) };
}
