import type { ErrorCode } from '../cli/errors.js';

/** Methods Dida365 exposes through either channel. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Query values are stringified; null and undefined entries are dropped. */
export type QueryValue = string | number | boolean | null | undefined;

/**
 * A channel-neutral request description built by domain modules. It never
 * carries a base URL or credentials: the client owning the channel adds both.
 */
export interface RequestSpec {
  method: HttpMethod;
  /** Path below the channel base URL, e.g. `/project` or `/batch/check/0`. */
  path: string;
  query?: Record<string, QueryValue>;
  body?: unknown;
}

/** A fully resolved request handed to a transport. */
export interface TransportRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

/** Raw response returned by a transport; status handling happens above it. */
export interface TransportResponse {
  status: number;
  data: unknown;
}

/** Raw HTTP IO. Tests inject a spy here so no test touches the network. */
export interface Transport {
  send(request: TransportRequest): Promise<TransportResponse>;
}

export interface HttpErrorOptions {
  status?: number;
  cause?: unknown;
}

/**
 * Every failure raised by the HTTP layer carries the shared `ErrorCode` so
 * command handlers can render the right envelope without inspecting messages.
 */
export class HttpError extends Error {
  readonly code: ErrorCode;
  readonly status?: number;

  constructor(code: ErrorCode, message: string, options: HttpErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'HttpError';
    this.code = code;
    this.status = options.status;
  }
}
