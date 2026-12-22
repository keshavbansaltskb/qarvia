/** A failed API call. "message" is always safe to show to the person using the app. */
export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code = ''
  ) {
    super(message);
    this.name = 'ApiFailure';
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string | null;
}

export async function api<T = Record<string, unknown>>(
  path: string,
  { method, body, token }: ApiOptions = {}
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // A request that never answers must not leave the page loading for ever.
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new ApiFailure('This is taking too long. Please try again.', 0, 'timeout');
    }
    throw new ApiFailure('You seem to be offline. Check your connection and try again.', 0, 'offline');
  }
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; error?: string; code?: string }
    | null;
  if (!res.ok || !data || data.ok === false) {
    throw new ApiFailure(
      data?.error || 'Something went wrong. Please try again.',
      res.status,
      data?.code ?? ''
    );
  }
  return data as T;
}

/** Runs one action on /api/state. */
export function act<T = Record<string, unknown>>(
  action: string,
  payload: unknown,
  token?: string | null
): Promise<T> {
  return api<T>('/api/state', { body: { action, payload }, token });
}

export function errorText(err: unknown): string {
  return err instanceof ApiFailure ? err.message : 'Something went wrong. Please try again.';
}
