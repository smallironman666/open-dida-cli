import { redact, redactText } from '../cli/redact.js';
import { HttpError, type QueryValue, type RequestSpec, type Transport, type TransportRequest, type TransportResponse } from './types.js';

/**
 * Delay before each retry of a rate-limited GET. The list length is also the
 * retry budget: four attempts in total.
 */
export const RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000, 4_000];

/** Error bodies are previewed, never echoed whole. */
export const MAX_ERROR_BODY_CHARS = 500;

const TICKTICK_ORIGIN = 'https://api.dida365.com';

/**
 * Fixed properties of one API channel. A client owns exactly one of these and
 * cannot be pointed anywhere else: the base URL and the guard coupled to it
 * are constants, not constructor input.
 */
export interface ChannelDefinition {
  /** Hard-coded base URL, without a trailing slash. */
  readonly baseUrl: string;
  /** Pathname of the base URL, used to prove the request stayed on channel. */
  readonly basePath: string;
  /** Path prefix owned by the other channel; requests to it are refused. */
  readonly foreignPathPrefix: string;
  /** Human-readable channel name used in diagnostics. */
  readonly name: string;
}

function isForeignPath(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`);
}

/**
 * Builds the request URL and enforces the channel boundary. Both the raw path
 * and the resolved URL are checked, so neither a direct cross-channel path nor
 * a `..` traversal can move a request to the other channel's credentials.
 */
export function resolveChannelUrl(channel: ChannelDefinition, path: string): URL {
  const safePath = redactText(path);
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new HttpError(
      'AUTH',
      `${channel.name} requires a site-absolute path, got ${JSON.stringify(safePath)}`,
    );
  }
  if (isForeignPath(path, channel.foreignPathPrefix)) {
    throw new HttpError(
      'AUTH',
      `${channel.name} cannot call ${channel.foreignPathPrefix} paths: ${safePath}`,
    );
  }

  const url = new URL(`${channel.baseUrl}${path}`);
  const onChannel =
    url.origin === TICKTICK_ORIGIN &&
    (url.pathname === channel.basePath || url.pathname.startsWith(`${channel.basePath}/`));
  if (!onChannel) {
    throw new HttpError('AUTH', `${channel.name} path escapes ${channel.basePath}: ${safePath}`);
  }
  return url;
}

function appendQuery(url: URL, query: Record<string, QueryValue> | undefined): void {
  if (query === undefined) {
    return;
  }
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
}

/**
 * Turns a channel-neutral spec into a transport request. Credentials and the
 * base URL come from the client, so domain modules can never supply either.
 */
export function buildTransportRequest(
  channel: ChannelDefinition,
  spec: RequestSpec,
  headers: Record<string, string>,
): TransportRequest {
  const url = resolveChannelUrl(channel, spec.path);
  appendQuery(url, spec.query);

  const body = spec.body === undefined ? undefined : JSON.stringify(spec.body);
  return {
    method: spec.method.toUpperCase(),
    url: url.href,
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    body,
  };
}

function snippet(data: unknown): string {
  if (data === undefined || data === null) {
    return '';
  }

  let text: string;
  if (typeof data === 'string') {
    text = data;
  } else {
    // Structured bodies can echo credential fields under their own names, so
    // redact by key before serialising; text rules alone would miss them.
    const redacted = redact(data);
    try {
      text = JSON.stringify(redacted) ?? String(redacted);
    } catch {
      text = String(redacted);
    }
  }
  // Redact first, truncate second: a credential never survives at the cut.
  return redactText(text).slice(0, MAX_ERROR_BODY_CHARS);
}

function interpretResponse(request: TransportRequest, response: TransportResponse): unknown {
  const { status, data } = response;
  const url = redactText(request.url);

  if (status >= 200 && status < 300) {
    return data;
  }
  if (status >= 300 && status < 400) {
    throw new HttpError(
      'API',
      `${request.method} ${url} returned redirect status ${status}; redirects are not followed`,
      { status },
    );
  }

  const detail = snippet(data);
  const suffix = detail.length > 0 ? `: ${detail}` : '';
  throw new HttpError('API', `${request.method} ${url} failed with status ${status}${suffix}`, {
    status,
  });
}

function describeFailure(request: TransportRequest, error: unknown): string {
  const url = redactText(request.url);
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return `${request.method} ${url} timed out`;
  }
  const reason = error instanceof Error ? error.message : String(error);
  return `${request.method} ${url} failed: ${redactText(reason)}`;
}

async function sendOnce(transport: Transport, request: TransportRequest): Promise<TransportResponse> {
  try {
    return await transport.send(request);
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError('NETWORK', describeFailure(request, error), { cause: error });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sends one request through the transport: retries rate-limited GETs with
 * exponential backoff, then maps the final status to success or an `API`
 * error. Transport failures surface as `NETWORK`. Non-GET requests are never
 * replayed, because a write may already have been applied upstream.
 */
export async function executeRequest(
  transport: Transport,
  request: TransportRequest,
): Promise<unknown> {
  const replayable = request.method === 'GET';

  for (let retries = 0; ; retries += 1) {
    const response = await sendOnce(transport, request);
    const canRetry =
      replayable && response.status === 429 && retries < RETRY_DELAYS_MS.length;
    if (!canRetry) {
      return interpretResponse(request, response);
    }
    await sleep(RETRY_DELAYS_MS[retries]);
  }
}
