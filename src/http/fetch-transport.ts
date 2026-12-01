import type { Transport, TransportRequest, TransportResponse } from './types.js';

/** Every request is abandoned after this long, surfacing as a NETWORK error. */
export const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Minimal transport over the platform `fetch`. It performs raw IO only:
 * status interpretation, retries and credential handling live above it, so a
 * test transport can replace it without losing those behaviours.
 */
export class FetchTransport implements Transport {
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = globalThis.fetch) {
    this.fetchImpl = fetchImpl;
    Object.freeze(this);
  }

  async send(request: TransportRequest): Promise<TransportResponse> {
    const response = await this.fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      // A redirect would replay the request — and its credentials — at a
      // location the channel guard never inspected.
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    return { status: response.status, data: await readBody(response) };
  }
}

/**
 * Decodes the body as JSON when possible and falls back to raw text so error
 * previews keep the server's wording.
 */
async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) {
    return undefined;
  }

  const text = await response.text();
  if (text.length === 0) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}
