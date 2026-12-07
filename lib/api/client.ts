/**
 * Small fetch wrapper for the Yakap Rust API.
 *
 * Sign-in uses the httpOnly `yakap_family_session` cookie, so every request sends
 * `credentials: "include"`. On iOS and Android the cookie is stored and sent by the
 * phone's own networking layer; the app never reads or stores the token itself.
 */

const DEFAULT_API_URL = 'https://yakap-api-a908.onrender.com';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, '');

/** One attempt may wait this long, because a sleeping Render server takes 30 to 50 seconds to wake. */
const ATTEMPT_TIMEOUT_MS = 65_000;
/** After this long without an answer, the app says the server is waking up. */
const SLOW_AFTER_MS = 4_000;
const READ_RETRY_DELAYS_MS = [1_500, 3_000, 6_000];
/** Writes get one retry, and only when the connection failed outright (see shouldRetry). */
const WRITE_RETRY_DELAYS_MS = [1_500];

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The first message for one form field, from `details: { field: ["..."] }`. */
  fieldError(field: string): string | undefined {
    const details = this.details as Record<string, unknown> | undefined;
    const value = details?.[field];
    if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : undefined;
    return typeof value === 'string' ? value : undefined;
  }

  get isNetwork() {
    return this.code === 'NETWORK' || this.code === 'TIMEOUT';
  }

  get isUnauthorized() {
    return this.status === 401;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}

// ---- Slow-request tracking, shown as a "waking up" banner -------------------------------

type SlowListener = (slow: boolean) => void;
const slowListeners = new Set<SlowListener>();
let slowRequests = 0;

function setSlow(delta: number) {
  const before = slowRequests > 0;
  slowRequests = Math.max(0, slowRequests + delta);
  const after = slowRequests > 0;
  if (before !== after) slowListeners.forEach((listener) => listener(after));
}

export function subscribeToSlowRequests(listener: SlowListener): () => void {
  slowListeners.add(listener);
  return () => {
    slowListeners.delete(listener);
  };
}

export const isServerSlow = () => slowRequests > 0;

// ---- Requests ----------------------------------------------------------------------------

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  json?: unknown;
  form?: FormData;
  query?: Record<string, string | undefined>;
  /**
   * Reads, and requests marked `retry: true` such as sign-in, are retried after connection
   * failures, timeouts and gateway errors. Other writes are retried once, only after a connection
   * failure, and never after a timeout, when the server may already have saved the change.
   */
  retry?: boolean;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function apiUrl(path: string, query?: Record<string, string | undefined>): string {
  const url = path.startsWith('http') ? path : `${API_URL}${path.startsWith('/') ? '' : '/'}${path}`;
  const params = Object.entries(query ?? {}).filter((entry): entry is [string, string] => Boolean(entry[1]));
  if (params.length === 0) return url;
  const search = params.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
  return `${url}${url.includes('?') ? '&' : '?'}${search}`;
}

/** One HTTP attempt with a timeout, returning the raw response. */
export async function rawFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    setSlow(1);
  }, SLOW_AFTER_MS);
  try {
    return await fetch(url, { ...init, credentials: 'include', signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'TIMEOUT', 'The Yakap server took too long to answer. Please try again.');
    }
    throw new ApiError(0, 'NETWORK', "Can't reach the Yakap server. Check your internet connection.", error);
  } finally {
    clearTimeout(timeout);
    clearTimeout(slowTimer);
    if (markedSlow) setSlow(-1);
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

async function readError(response: Response): Promise<ApiError> {
  const body: ErrorBody | null = await response.json().then(
    (value: unknown) => value as ErrorBody,
    () => null,
  );
  const fallback =
    response.status >= 500
      ? 'The Yakap server had a problem. Please try again in a moment.'
      : `The request failed (${response.status}).`;
  return new ApiError(
    response.status,
    body?.error?.code ?? 'HTTP_ERROR',
    body?.error?.message ?? fallback,
    body?.error?.details,
  );
}

const isRetryable = (error: unknown) =>
  error instanceof ApiError && (error.isNetwork || error.status === 502 || error.status === 503 || error.status === 504);

const isConnectionFailure = (error: unknown) => error instanceof ApiError && error.code === 'NETWORK';

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? (options.json !== undefined || options.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  } else if (options.form) {
    // Leave Content-Type unset so the multipart boundary is added automatically.
    body = options.form as unknown as BodyInit;
  }

  const fullRetry = options.retry ?? method === 'GET';
  const retries = fullRetry ? READ_RETRY_DELAYS_MS : WRITE_RETRY_DELAYS_MS;
  const canRetry = fullRetry ? isRetryable : isConnectionFailure;
  const url = apiUrl(path, options.query);

  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await rawFetch(url, { method, headers, body });
      if (!response.ok) throw await readError(response);
      const text = await response.text();
      return (text ? JSON.parse(text) : null) as T;
    } catch (error) {
      if (attempt < retries.length && canRetry(error)) {
        await wait(retries[attempt]);
        continue;
      }
      throw error;
    }
  }
}
