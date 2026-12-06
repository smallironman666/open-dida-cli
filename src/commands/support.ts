import { PROGRAM_NAME } from '../cli/identity.js';
import type { CommandContext } from '../cli/context.js';
import { CliExit } from '../cli/errors.js';
import { loadOpenapiToken, loadWebCredentials, type WebCredentials } from '../config/store.js';
import { OpenApiClient } from '../http/openapi-client.js';
import { WebClient } from '../http/web-client.js';
import { HttpError, type RequestSpec } from '../http/types.js';

/** The subset of either client that command and domain layers need. */
export interface ApiClient {
  request<T>(spec: RequestSpec): Promise<T>;
}

export interface CommandDeps {
  openapi?: ApiClient;
  web?: ApiClient;
  token?: string;
  webCredentials?: WebCredentials;
  inboxId?: string;
}

export const OPENAPI_HINT = `store the OpenAPI token first: ${PROGRAM_NAME} auth token --token-stdin < token.txt`;
const WEB_HINT =
  `store the web session first: ${PROGRAM_NAME} auth web --token-stdin < web.json`;

function debugSink(ctx: CommandContext): ((line: string) => void) | undefined {
  return ctx.debug ? (line) => ctx.stderr.write(`${line}\n`) : undefined;
}

export function openApiFor(
  ctx: CommandContext,
  command: string,
  deps: CommandDeps,
): ApiClient {
  if (deps.openapi !== undefined) {
    return deps.openapi;
  }
  const token = deps.token ?? loadOpenapiToken();
  if (token === undefined) {
    ctx.fail(command, {
      code: 'AUTH',
      message: 'no OpenAPI token is stored',
      hint: OPENAPI_HINT,
    });
  }
  return new OpenApiClient(token, undefined, debugSink(ctx));
}

export function webFor(ctx: CommandContext, command: string, deps: CommandDeps): ApiClient {
  if (deps.web !== undefined) {
    return deps.web;
  }
  const credentials = deps.webCredentials ?? loadWebCredentials();
  if (credentials === undefined) {
    ctx.fail(command, {
      code: 'AUTH',
      message: 'no web session credentials are stored',
      hint: WEB_HINT,
    });
  }
  return new WebClient(credentials, undefined, debugSink(ctx));
}

/** Renders an error through the shared envelope and unwinds the command. */
export function failFrom(ctx: CommandContext, command: string, error: unknown): never {
  if (error instanceof CliExit) {
    throw error;
  }
  if (error instanceof HttpError) {
    ctx.fail(command, {
      code: error.code,
      message: error.message,
      hint: error.code === 'AUTH' ? OPENAPI_HINT : undefined,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  ctx.fail(command, { code: 'API', message });
}

/**
 * Dry-run prints the exact request and stops before any transport call.
 * A real run sends the request and returns its payload.
 */
export async function executeOrDryRun<T>(
  ctx: CommandContext,
  command: string,
  client: ApiClient,
  spec: RequestSpec,
): Promise<{ dryRun: false; data: T } | { dryRun: true }> {
  if (ctx.dryRun) {
    ctx.printOk(command, { dryRun: true, request: spec });
    return { dryRun: true };
  }
  return { dryRun: false, data: await client.request<T>(spec) };
}
