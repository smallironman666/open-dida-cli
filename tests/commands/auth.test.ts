import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerAuth } from '../../src/commands/auth';
import { configDir } from '../../src/config/paths';
import { loadOpenapiToken, loadWebCredentials } from '../../src/config/store';

const CREDENTIAL_ENV_KEYS = [
  'DIDA365_TOKEN',
  'DIDA_WEB_COOKIE_T',
  'DIDA_WEB_CSRF_TOKEN',
  'DIDA_WEB_DEVICE',
] as const;

let home: string;
const savedEnv: Record<string, string | undefined> = {};

function openapiFile(): string {
  return join(configDir(), 'openapi.json');
}

function webFile(): string {
  return join(configDir(), 'web.json');
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs the CLI with `auth` mounted and stdin replaced by `stdin`. When `stdin`
 * is a function it must resolve to the piped text; passing a reason-bearing
 * rejecter lets a test prove the command never touches stdin.
 */
async function run(
  args: string[],
  stdin: string | (() => Promise<string>) = '',
): Promise<RunResult> {
  const out: string[] = [];
  const err: string[] = [];
  const readStdin = typeof stdin === 'function' ? stdin : async (): Promise<string> => stdin;
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerAuth(program, ctx, { stdin: readStdin }),
  ];

  const code = await runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  });

  return { code, stdout: out.join(''), stderr: err.join('') };
}

function envelope(result: RunResult): Record<string, unknown> {
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

function errorEnvelope(result: RunResult): { code: string; message: string; hint?: string } {
  const parsed = JSON.parse(result.stderr) as {
    error: { code: string; message: string; hint?: string };
  };
  return parsed.error;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'odida-auth-'));
  for (const key of CREDENTIAL_ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  process.env.HOME = home;
});

afterEach(() => {
  for (const key of CREDENTIAL_ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  rmSync(home, { recursive: true, force: true });
});

describe('auth token', () => {
  it('saves the token read from stdin and reports only its source', async () => {
    const { code, stdout, stderr } = await run(
      ['auth', 'token', '--token-stdin'],
      '  secret-openapi-token\n',
    );

    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(envelope({ code, stdout, stderr })).toEqual({
      ok: true,
      command: 'auth token',
      data: { openapi: 'file' },
    });
    expect(loadOpenapiToken()).toBe('secret-openapi-token');
  });

  it('never echoes the token', async () => {
    const token = 'secret-openapi-token';
    const { stdout, stderr } = await run(['auth', 'token', '--token-stdin'], `${token}\n`);

    expect(stdout).not.toContain(token);
    expect(stderr).not.toContain(token);
  });

  it('rejects empty stdin with USAGE and stores nothing', async () => {
    const { code, stdout, stderr } = await run(['auth', 'token', '--token-stdin'], ' \n\t\n');

    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(errorEnvelope({ code, stdout, stderr })).toMatchObject({ code: 'USAGE' });
    expect(existsSync(openapiFile())).toBe(false);
  });

  it('refuses without --token-stdin and never reads stdin', async () => {
    let stdinRead = false;
    const { code, stdout, stderr } = await run(['auth', 'token'], async () => {
      stdinRead = true;
      return 'unexpected-token';
    });

    expect(code).toBe(1);
    expect(stdinRead).toBe(false);
    expect(stdout).toBe('');
    expect(errorEnvelope({ code, stdout, stderr })).toEqual({
      code: 'USAGE',
      message: 'missing required option --token-stdin',
      hint: expect.any(String),
    });
    expect(existsSync(openapiFile())).toBe(false);
  });

  it('reports a filesystem failure as an AUTH envelope', async () => {
    // A regular file where the config directory should be makes every write fail.
    writeFileSync(join(home, '.config'), 'not a directory');

    const { code, stdout, stderr } = await run(
      ['auth', 'token', '--token-stdin'],
      '  secret-openapi-token\n',
    );

    expect(code).toBe(2);
    expect(stdout).toBe('');
    expect(JSON.parse(stderr)).toMatchObject({
      ok: false,
      error: { code: 'AUTH', message: expect.stringContaining('cannot save the OpenAPI token') },
    });
    expect(`${stdout}${stderr}`).not.toContain('secret-openapi-token');
  });
});

describe('auth web', () => {
  it('saves the cookie trio read from stdin as JSON', async () => {
    const credentials = { t: 'secret-cookie-t', csrfToken: 'secret-csrf', device: 'secret-device' };
    const { code, stdout, stderr } = await run(
      ['auth', 'web', '--token-stdin'],
      JSON.stringify(credentials),
    );

    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(envelope({ code, stdout, stderr })).toEqual({
      ok: true,
      command: 'auth web',
      data: { web: 'file' },
    });
    expect(loadWebCredentials()).toEqual(credentials);
    for (const value of Object.values(credentials)) {
      expect(stdout).not.toContain(value);
      expect(stderr).not.toContain(value);
    }
  });

  it('names every missing field', async () => {
    const { code, stdout, stderr } = await run(['auth', 'web', '--token-stdin'], '{"t":"a"}');

    expect(code).toBe(1);
    expect(stdout).toBe('');
    const error = errorEnvelope({ code, stdout, stderr });
    expect(error.code).toBe('USAGE');
    expect(error.message).toBe('missing required fields: csrfToken, device');
    expect(existsSync(webFile())).toBe(false);
  });

  it('treats blank field values as missing', async () => {
    const { code, stdout, stderr } = await run(
      ['auth', 'web', '--token-stdin'],
      '{"t":"","csrfToken":"b","device":"c"}',
    );

    expect(code).toBe(1);
    const error = errorEnvelope({ code, stdout, stderr });
    expect(error.code).toBe('USAGE');
    expect(error.message).toBe('missing required field: t');
    expect(existsSync(webFile())).toBe(false);
  });

  it('rejects stdin that is not a JSON object', async () => {
    for (const stdin of ['not-json', '[]', 'null']) {
      const { code, stdout, stderr } = await run(['auth', 'web', '--token-stdin'], stdin);

      expect(code).toBe(1);
      expect(errorEnvelope({ code, stdout, stderr })).toMatchObject({ code: 'USAGE' });
      expect(existsSync(webFile())).toBe(false);
    }
  });

  it('refuses without --token-stdin and never reads stdin', async () => {
    let stdinRead = false;
    const { code, stdout, stderr } = await run(['auth', 'web'], async () => {
      stdinRead = true;
      return '{}';
    });

    expect(code).toBe(1);
    expect(stdinRead).toBe(false);
    expect(errorEnvelope({ code, stdout, stderr })).toEqual({
      code: 'USAGE',
      message: 'missing required option --token-stdin',
      hint: expect.any(String),
    });
    expect(existsSync(webFile())).toBe(false);
  });
});

describe('auth status', () => {
  it('reports none for both kinds when nothing is stored', async () => {
    const { code, stdout, stderr } = await run(['auth', 'status', '--json']);

    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(envelope({ code, stdout, stderr })).toEqual({
      ok: true,
      command: 'auth status',
      data: { openapi: 'none', web: 'none' },
    });
  });

  it('reports file sources after credentials are saved', async () => {
    await run(['auth', 'token', '--token-stdin'], 'secret-openapi-token');
    await run(
      ['auth', 'web', '--token-stdin'],
      JSON.stringify({ t: 'secret-cookie-t', csrfToken: 'secret-csrf', device: 'secret-device' }),
    );

    const { code, stdout } = await run(['auth', 'status', '--json']);
    expect(envelope({ code, stdout, stderr: '' })).toMatchObject({
      data: { openapi: 'file', web: 'file' },
    });
  });

  it('reports env when the environment supplies the credentials', async () => {
    process.env.DIDA365_TOKEN = 'secret-env-token';
    process.env.DIDA_WEB_COOKIE_T = 'secret-env-cookie';
    process.env.DIDA_WEB_CSRF_TOKEN = 'secret-env-csrf';
    process.env.DIDA_WEB_DEVICE = 'secret-env-device';

    const { code, stdout, stderr } = await run(['auth', 'status', '--json']);

    expect(envelope({ code, stdout, stderr })).toEqual({
      ok: true,
      command: 'auth status',
      data: { openapi: 'env', web: 'env' },
    });
    expect(stdout).not.toContain('secret-env');
  });

  it('accepts the global --json switch before the subcommand', async () => {
    const { code, stdout } = await run(['--json', 'auth', 'status']);
    expect(code).toBe(0);
    expect(envelope({ code, stdout, stderr: '' })).toMatchObject({
      ok: true,
      data: { openapi: 'none', web: 'none' },
    });
  });
});

describe('auth logout', () => {
  async function storeBoth(): Promise<void> {
    await run(['auth', 'token', '--token-stdin'], 'secret-openapi-token');
    await run(
      ['auth', 'web', '--token-stdin'],
      JSON.stringify({ t: 'secret-cookie-t', csrfToken: 'secret-csrf', device: 'secret-device' }),
    );
  }

  it('clears both kinds by default', async () => {
    await storeBoth();

    const { code, stdout, stderr } = await run(['auth', 'logout']);

    expect(code).toBe(0);
    expect(envelope({ code, stdout, stderr })).toEqual({
      ok: true,
      command: 'auth logout',
      data: { cleared: ['openapi', 'web'], openapi: 'none', web: 'none' },
    });
    expect(existsSync(openapiFile())).toBe(false);
    expect(existsSync(webFile())).toBe(false);
  });

  it('clears only the openapi token when asked', async () => {
    await storeBoth();

    const { code, stdout } = await run(['auth', 'logout', 'openapi']);

    expect(envelope({ code, stdout, stderr: '' })).toMatchObject({
      data: { cleared: ['openapi'], openapi: 'none', web: 'file' },
    });
    expect(existsSync(openapiFile())).toBe(false);
    expect(existsSync(webFile())).toBe(true);
  });

  it('clears only the web credentials when asked', async () => {
    await storeBoth();

    const { code, stdout } = await run(['auth', 'logout', 'web']);

    expect(envelope({ code, stdout, stderr: '' })).toMatchObject({
      data: { cleared: ['web'], openapi: 'file', web: 'none' },
    });
    expect(existsSync(openapiFile())).toBe(true);
    expect(existsSync(webFile())).toBe(false);
  });

  it('rejects an unknown target with USAGE', async () => {
    const { code, stdout, stderr } = await run(['auth', 'logout', 'bogus']);

    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(errorEnvelope({ code, stdout, stderr })).toMatchObject({ code: 'USAGE' });
  });

  it('keeps reporting env after the file is cleared', async () => {
    await storeBoth();
    process.env.DIDA365_TOKEN = 'secret-env-token';

    const { code, stdout } = await run(['auth', 'logout', 'openapi']);

    expect(envelope({ code, stdout, stderr: '' })).toMatchObject({
      data: { cleared: ['openapi'], openapi: 'env', web: 'file' },
    });
    expect(existsSync(openapiFile())).toBe(false);
  });
});

describe('default wiring', () => {
  it('mounts auth in the built-in registry', async () => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runCli(['auth', 'status', '--json'], {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
    });

    expect(code).toBe(0);
    expect(err.join('')).toBe('');
    expect(JSON.parse(out.join(''))).toEqual({
      ok: true,
      command: 'auth status',
      data: { openapi: 'none', web: 'none' },
    });
  });
});
