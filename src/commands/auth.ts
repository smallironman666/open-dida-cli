import type { Command } from 'commander';
import { PROGRAM_NAME } from '../cli/identity.js';
import type { CommandContext } from '../cli/context.js';
import {
  clearOpenapiToken,
  clearWebCredentials,
  credentialSource,
  saveOpenapiToken,
  saveWebCredentials,
  type WebCredentials,
} from '../config/store.js';

/**
 * Runtime dependencies that commands cannot obtain from the process itself.
 * Tests replace `stdin` so no case ever waits on a real terminal.
 */
export interface AuthDeps {
  /** Resolves with everything piped into the process. */
  stdin: () => Promise<string>;
}

const WEB_FIELDS: ReadonlyArray<keyof WebCredentials> = ['t', 'csrfToken', 'device'];
const LOGOUT_TARGETS = ['openapi', 'web', 'all'] as const;
type LogoutTarget = (typeof LOGOUT_TARGETS)[number];

const TOKEN_HINT =
  `pipe the token into stdin: ${PROGRAM_NAME} auth token --token-stdin < token.txt`;
const WEB_HINT =
  'pipe a JSON object with the t, csrfToken and device fields into stdin: ' +
  `${PROGRAM_NAME} auth web --token-stdin < web.json`;

interface TokenOptions {
  tokenStdin?: boolean;
}

/**
 * Reads the whole of stdin. A terminal would block waiting for input that no
 * prompt is asking for, so interactive use is refused with an explanatory
 * message instead of hanging.
 */
async function readProcessStdin(): Promise<string> {
  if (process.stdin.isTTY === true) {
    throw new Error('stdin is a terminal; this command only reads piped input');
  }

  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Reads stdin through the injected reader, turning a read failure into USAGE. */
async function readPipedInput(
  ctx: CommandContext,
  command: string,
  deps: Partial<AuthDeps>,
  hint: string,
): Promise<string> {
  try {
    return await (deps.stdin ?? readProcessStdin)();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    ctx.fail(command, { code: 'USAGE', message: `cannot read stdin: ${reason}`, hint });
  }
}

/**
 * Runs a credential file operation, reporting a filesystem failure as AUTH so
 * the error stays inside the JSON envelope. The message names the action and
 * the system reason only, never the credential value.
 */
function persistCredentials(
  ctx: CommandContext,
  command: string,
  action: string,
  operation: () => void,
): void {
  try {
    operation();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    ctx.fail(command, {
      code: 'AUTH',
      message: `cannot ${action}: ${reason}`,
      hint: 'check that the open-dida-cli config directory is writable',
    });
  }
}

/** Requires the `--token-stdin` switch; there is no interactive input mode. */
function requireTokenStdin(
  ctx: CommandContext,
  command: string,
  enabled: boolean | undefined,
  hint: string,
): void {
  if (enabled !== true) {
    ctx.fail(command, { code: 'USAGE', message: 'missing required option --token-stdin', hint });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonObject(input: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(input);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** A credential field is usable only when it is a non-blank string. */
function normalizeField(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function missingWebFields(source: Record<string, unknown>): Array<keyof WebCredentials> {
  return WEB_FIELDS.filter((field) => normalizeField(source[field]) === undefined);
}

/** Builds the credentials from input already checked by `missingWebFields`. */
function toWebCredentials(source: Record<string, unknown>): WebCredentials {
  return {
    t: normalizeField(source.t) as string,
    csrfToken: normalizeField(source.csrfToken) as string,
    device: normalizeField(source.device) as string,
  };
}

function isLogoutTarget(value: string): value is LogoutTarget {
  return (LOGOUT_TARGETS as readonly string[]).includes(value);
}

export function registerAuth(
  program: Command,
  ctx: CommandContext,
  deps: Partial<AuthDeps> = {},
): void {
  const auth = program.command('auth').description('manage stored Dida365 credentials');

  auth
    .command('token')
    .description('store the OpenAPI token read from stdin')
    .option('--token-stdin', 'read the token from stdin')
    .action(async (options: TokenOptions) => {
      requireTokenStdin(ctx, 'auth token', options.tokenStdin, TOKEN_HINT);

      const token = (await readPipedInput(ctx, 'auth token', deps, TOKEN_HINT)).trim();
      if (token.length === 0) {
        ctx.fail('auth token', {
          code: 'USAGE',
          message: 'no token received on stdin',
          hint: TOKEN_HINT,
        });
      }

      persistCredentials(ctx, 'auth token', 'save the OpenAPI token', () =>
        saveOpenapiToken(token),
      );
      ctx.printOk('auth token', { openapi: credentialSource('openapi') });
    });

  auth
    .command('web')
    .description('store the web session cookie trio read from stdin')
    .option('--token-stdin', 'read the credentials from stdin')
    .action(async (options: TokenOptions) => {
      requireTokenStdin(ctx, 'auth web', options.tokenStdin, WEB_HINT);

      const source = parseJsonObject(await readPipedInput(ctx, 'auth web', deps, WEB_HINT));
      if (source === undefined) {
        ctx.fail('auth web', {
          code: 'USAGE',
          message: 'stdin must be a JSON object with the t, csrfToken and device fields',
          hint: WEB_HINT,
        });
      }

      const missing = missingWebFields(source);
      if (missing.length > 0) {
        const label = missing.length === 1 ? 'field' : 'fields';
        ctx.fail('auth web', {
          code: 'USAGE',
          message: `missing required ${label}: ${missing.join(', ')}`,
          hint: WEB_HINT,
        });
      }

      persistCredentials(ctx, 'auth web', 'save the web credentials', () =>
        saveWebCredentials(toWebCredentials(source)),
      );
      ctx.printOk('auth web', { web: credentialSource('web') });
    });

  auth
    .command('status')
    .description('report where each credential comes from')
    .action(() => {
      ctx.printOk('auth status', {
        openapi: credentialSource('openapi'),
        web: credentialSource('web'),
      });
    });

  auth
    .command('logout')
    .description('remove stored credentials')
    .argument('[target]', "what to remove: 'openapi', 'web' or 'all'", 'all')
    .action((target: string) => {
      if (!isLogoutTarget(target)) {
        ctx.fail('auth logout', {
          code: 'USAGE',
          message: `unknown logout target: ${target}`,
          hint: "use 'openapi', 'web' or 'all'",
        });
      }

      const cleared: string[] = [];
      if (target !== 'web') {
        persistCredentials(ctx, 'auth logout', 'remove the OpenAPI token', clearOpenapiToken);
        cleared.push('openapi');
      }
      if (target !== 'openapi') {
        persistCredentials(ctx, 'auth logout', 'remove the web credentials', clearWebCredentials);
        cleared.push('web');
      }

      ctx.printOk('auth logout', {
        cleared,
        openapi: credentialSource('openapi'),
        web: credentialSource('web'),
      });
    });
}
