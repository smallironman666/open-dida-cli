import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { configDir } from './paths.js';

export { configDir } from './paths.js';

/** Web session credentials scraped from the Dida365 web app. */
export interface WebCredentials {
  /** Value of the `t` cookie. */
  cookieT: string;
  /** CSRF token sent as `x-csrftoken`. */
  csrfToken: string;
  /** Device identifier sent as `device`. */
  device: string;
}

/** Credentials are readable by the owner only; the directory too. */
const FILE_MODE = 0o600;
const DIR_MODE = 0o700;

const OPENAPI_FILE = 'openapi.json';
const WEB_FILE = 'web.json';

const OPENAPI_ENV = 'DIDA365_TOKEN';
const WEB_ENV: Readonly<Record<keyof WebCredentials, string>> = {
  cookieT: 'DIDA_WEB_COOKIE_T',
  csrfToken: 'DIDA_WEB_CSRF_TOKEN',
  device: 'DIDA_WEB_DEVICE',
};

const WEB_FIELDS = Object.keys(WEB_ENV) as Array<keyof WebCredentials>;

/**
 * Reads an environment variable, treating an empty value as absent so a
 * blank shell export never shadows a stored credential.
 */
function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value !== undefined && value.length > 0 ? value : undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns the parsed file, or undefined when it is absent or unreadable. */
function readCredentialFile(name: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(configDir(), name), 'utf8'));
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function writeCredentialFile(name: string, data: Record<string, string>): void {
  const dir = configDir();
  mkdirSync(dir, { recursive: true, mode: DIR_MODE });

  const file = join(dir, name);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, { mode: FILE_MODE });
  // `mode` only applies when the file is created; re-assert it so a file left
  // behind with looser permissions is tightened on the next save.
  chmodSync(file, FILE_MODE);
}

function clearCredentialFile(name: string): void {
  rmSync(join(configDir(), name), { force: true });
}

export function loadOpenapiToken(): string | undefined {
  return readEnv(OPENAPI_ENV) ?? asNonEmptyString(readCredentialFile(OPENAPI_FILE)?.token);
}

export function saveOpenapiToken(token: string): void {
  writeCredentialFile(OPENAPI_FILE, { token });
}

export function clearOpenapiToken(): void {
  clearCredentialFile(OPENAPI_FILE);
}

/**
 * Returns the web session credentials, with each field taken from the
 * environment when exported and from `web.json` otherwise. Undefined unless
 * all three fields are available, since a partial session cannot sign requests.
 */
export function loadWebCredentials(): WebCredentials | undefined {
  const stored = readCredentialFile(WEB_FILE);

  const cookieT = readEnv(WEB_ENV.cookieT) ?? asNonEmptyString(stored?.cookieT);
  const csrfToken = readEnv(WEB_ENV.csrfToken) ?? asNonEmptyString(stored?.csrfToken);
  const device = readEnv(WEB_ENV.device) ?? asNonEmptyString(stored?.device);

  if (cookieT === undefined || csrfToken === undefined || device === undefined) {
    return undefined;
  }
  return { cookieT, csrfToken, device };
}

export function saveWebCredentials(credentials: WebCredentials): void {
  writeCredentialFile(WEB_FILE, {
    cookieT: credentials.cookieT,
    csrfToken: credentials.csrfToken,
    device: credentials.device,
  });
}

export function clearWebCredentials(): void {
  clearCredentialFile(WEB_FILE);
}

/**
 * Reports where a credential would come from. The environment wins over the
 * file; `none` means nothing usable is stored.
 */
export function credentialSource(kind: 'openapi' | 'web'): 'env' | 'file' | 'none' {
  const loaded = kind === 'openapi' ? loadOpenapiToken() : loadWebCredentials();
  if (loaded === undefined) {
    return 'none';
  }

  const envPresent =
    kind === 'openapi'
      ? readEnv(OPENAPI_ENV) !== undefined
      : WEB_FIELDS.some((field) => readEnv(WEB_ENV[field]) !== undefined);

  return envPresent ? 'env' : 'file';
}
