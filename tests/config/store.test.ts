import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configDir } from '../../src/config/paths';
import {
  clearOpenapiToken,
  clearWebCredentials,
  credentialSource,
  loadOpenapiToken,
  loadWebCredentials,
  saveOpenapiToken,
  saveWebCredentials,
} from '../../src/config/store';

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

function modeOf(file: string): number {
  return statSync(file).mode & 0o777;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'odida-home-'));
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

describe('configDir', () => {
  it('lives under the current HOME', () => {
    expect(configDir()).toBe(join(home, '.config', 'open-dida-cli'));
  });

  it('does not exist until something is written', () => {
    expect(existsSync(configDir())).toBe(false);
  });
});

describe('openapi token store', () => {
  it('returns undefined when nothing is stored', () => {
    expect(loadOpenapiToken()).toBeUndefined();
    expect(credentialSource('openapi')).toBe('none');
  });

  it('creates the config directory with owner-only permissions', () => {
    saveOpenapiToken('token-1');
    expect(modeOf(configDir())).toBe(0o700);
  });

  it('persists the token in openapi.json with mode 0600', () => {
    saveOpenapiToken('token-1');

    expect(modeOf(openapiFile())).toBe(0o600);
    expect(JSON.parse(readFileSync(openapiFile(), 'utf8'))).toEqual({ token: 'token-1' });
    expect(loadOpenapiToken()).toBe('token-1');
    expect(credentialSource('openapi')).toBe('file');
  });

  it('tightens the permissions of an already existing file', () => {
    mkdirSync(configDir(), { recursive: true });
    writeFileSync(openapiFile(), '{"token":"old"}', { mode: 0o644 });
    expect(modeOf(openapiFile())).toBe(0o644);

    saveOpenapiToken('new');

    expect(modeOf(openapiFile())).toBe(0o600);
    expect(loadOpenapiToken()).toBe('new');
  });

  it('lets DIDA365_TOKEN win over the stored file', () => {
    saveOpenapiToken('from-file');
    process.env.DIDA365_TOKEN = 'from-env';

    expect(loadOpenapiToken()).toBe('from-env');
    expect(credentialSource('openapi')).toBe('env');
  });

  it('ignores an empty DIDA365_TOKEN', () => {
    saveOpenapiToken('from-file');
    process.env.DIDA365_TOKEN = '';

    expect(loadOpenapiToken()).toBe('from-file');
    expect(credentialSource('openapi')).toBe('file');
  });

  it('clears the stored token', () => {
    saveOpenapiToken('token-1');
    clearOpenapiToken();

    expect(existsSync(openapiFile())).toBe(false);
    expect(loadOpenapiToken()).toBeUndefined();
    expect(credentialSource('openapi')).toBe('none');
  });

  it('tolerates clearing a token that was never stored', () => {
    expect(() => clearOpenapiToken()).not.toThrow();
  });
});

describe('credential file hardening', () => {
  it('tightens an existing config directory to 0700', () => {
    mkdirSync(configDir(), { recursive: true, mode: 0o755 });
    chmodSync(configDir(), 0o755);
    expect(modeOf(configDir())).toBe(0o755);

    saveOpenapiToken('token-1');

    expect(modeOf(configDir())).toBe(0o700);
  });

  it('replaces a symlinked credential file instead of writing through it', () => {
    mkdirSync(configDir(), { recursive: true });
    const target = join(home, 'target.json');
    writeFileSync(target, '{"token":"untouched"}', { mode: 0o644 });
    symlinkSync(target, openapiFile());

    saveOpenapiToken('fresh');

    expect(lstatSync(openapiFile()).isSymbolicLink()).toBe(false);
    expect(modeOf(openapiFile())).toBe(0o600);
    expect(readFileSync(target, 'utf8')).toBe('{"token":"untouched"}');
    expect(loadOpenapiToken()).toBe('fresh');
    // No temporary files or directories are left behind.
    expect(readdirSync(configDir())).toEqual(['openapi.json']);
  });

  it('refuses to use a config path that is a symlink', () => {
    const realDir = join(home, 'real-config');
    mkdirSync(realDir, { recursive: true });
    mkdirSync(join(home, '.config'), { recursive: true });
    symlinkSync(realDir, configDir());

    expect(() => saveOpenapiToken('token-1')).toThrow(/not a directory/);
    expect(readdirSync(realDir)).toEqual([]);
  });
});

describe('web credential store', () => {
  const credentials = { t: 'cookie-value', csrfToken: 'csrf-value', device: 'device-value' };

  it('returns undefined when nothing is stored', () => {
    expect(loadWebCredentials()).toBeUndefined();
    expect(credentialSource('web')).toBe('none');
  });

  it('round-trips through web.json with mode 0600', () => {
    saveWebCredentials(credentials);

    expect(modeOf(webFile())).toBe(0o600);
    expect(JSON.parse(readFileSync(webFile(), 'utf8'))).toEqual(credentials);
    expect(loadWebCredentials()).toEqual(credentials);
    expect(credentialSource('web')).toBe('file');
  });

  it('tightens the permissions of an already existing file', () => {
    mkdirSync(configDir(), { recursive: true });
    writeFileSync(webFile(), JSON.stringify(credentials), { mode: 0o644 });

    saveWebCredentials(credentials);

    expect(modeOf(webFile())).toBe(0o600);
  });

  it('overrides individual fields from the environment', () => {
    saveWebCredentials(credentials);
    process.env.DIDA_WEB_CSRF_TOKEN = 'csrf-from-env';

    expect(loadWebCredentials()).toEqual({ ...credentials, csrfToken: 'csrf-from-env' });
    expect(credentialSource('web')).toBe('env');
  });

  it('loads entirely from the environment when no file exists', () => {
    process.env.DIDA_WEB_COOKIE_T = 'env-cookie';
    process.env.DIDA_WEB_CSRF_TOKEN = 'env-csrf';
    process.env.DIDA_WEB_DEVICE = 'env-device';

    expect(loadWebCredentials()).toEqual({
      t: 'env-cookie',
      csrfToken: 'env-csrf',
      device: 'env-device',
    });
    expect(credentialSource('web')).toBe('env');
  });

  it('returns undefined when the credentials are incomplete', () => {
    process.env.DIDA_WEB_COOKIE_T = 'only-cookie';

    expect(loadWebCredentials()).toBeUndefined();
    expect(credentialSource('web')).toBe('none');
  });

  it('clears the stored credentials', () => {
    saveWebCredentials(credentials);
    clearWebCredentials();

    expect(existsSync(webFile())).toBe(false);
    expect(loadWebCredentials()).toBeUndefined();
    expect(credentialSource('web')).toBe('none');
  });
});

describe('corrupt credential files', () => {
  it('treats malformed JSON as missing instead of throwing', () => {
    mkdirSync(configDir(), { recursive: true });
    writeFileSync(openapiFile(), 'not json at all');
    writeFileSync(webFile(), '{');

    expect(loadOpenapiToken()).toBeUndefined();
    expect(loadWebCredentials()).toBeUndefined();
    expect(credentialSource('openapi')).toBe('none');
    expect(credentialSource('web')).toBe('none');
  });
});
