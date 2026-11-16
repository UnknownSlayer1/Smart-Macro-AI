import { auth } from '../firebase';

export async function callBackend<T>(path: '/api/gemini' | '/api/checkout', data: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in again.');
  const token = await user.getIdToken();
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(65000),
    });
  } catch {
    throw new Error('Unable to reach the server. Please try again.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message || 'This service is temporarily unavailable.');
  if (!result) throw new Error('The server returned an invalid response.');
  return result as T;
}
