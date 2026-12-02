const REDACTED = '[REDACTED]';
const CIRCULAR = '[Circular]';

/**
 * Object keys whose values must never be printed. Keys are compared by their
 * full, lower-cased name: `t` is a real (very short) credential key, so a
 * substring match would swallow ordinary fields like `title` or `total`.
 */
const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  'authorization',
  'cookie',
  'x-csrftoken',
  '_csrf_token',
  'csrftoken',
  'csrf',
  't',
  'device',
  'token',
  'access_token',
  'api_key',
  'apikey',
  'password',
]);

/**
 * Free-text rules for credentials that leak through strings rather than
 * object keys: header lines, bearer tokens and credential query parameters.
 * The delimiter in front of a query parameter is captured so the URL stays
 * readable (`?token=[REDACTED]`).
 */
const TEXT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/Authorization:\s*[^\s,;]+(?:\s+[^\s,;]+)?/gi, 'Authorization: [REDACTED]'],
  [/Cookie:\s*[^\n]+/gi, 'Cookie: [REDACTED]'],
  [/x-device:\s*\S+/gi, 'x-device: [REDACTED]'],
  [/x-csrftoken:\s*\S+/gi, 'x-csrftoken: [REDACTED]'],
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/(^|[?&])(t|_csrf_token|token|access_token|api_key|apikey)=([^&\s]+)/gi, '$1$2=[REDACTED]'],
];

/**
 * `message` and `stack` are scrubbed before the property walk. ES5-style
 * errors expose them as own enumerable properties, so walking them again
 * would copy the raw text back over the scrubbed value.
 */
const PRE_SCRUBBED_ERROR_KEYS: ReadonlySet<string> = new Set(['message', 'stack']);

/** Values that carry no credential fields and must keep their identity. */
function isPassThrough(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    Buffer.isBuffer(value) ||
    value instanceof Uint8Array
  );
}

function isSensitive(key: string): boolean {
  return SENSITIVE_KEYS.has(key.toLowerCase());
}

/** Request addresses carry credentials in the query string. */
function isUrlKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.includes('url') || lower.includes('href');
}

/**
 * Removes credentials embedded in free text, such as a header line or a URL
 * query string. Plain prose is left alone.
 */
export function redactText(input: string): string {
  return TEXT_RULES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), input);
}

function redactField(key: string, value: unknown, seen: WeakSet<object>): unknown {
  if (isSensitive(key)) {
    return REDACTED;
  }
  if (typeof value === 'string' && isUrlKey(key)) {
    return redactText(value);
  }
  return redactValue(value, seen);
}

function redactProperties(source: object, seen: WeakSet<object>): unknown {
  const entries = Object.entries(source);
  if (entries.length === 0) {
    return source;
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of entries) {
    result[key] = redactField(key, entry, seen);
  }
  return result;
}

/**
 * Errors keep their diagnosing fields and have their own enumerable
 * properties walked, so `err.config.headers` (the axios shape) is covered.
 */
function redactError(error: Error, seen: WeakSet<object>): Record<string, unknown> {
  const result: Record<string, unknown> = {
    name: error.name,
    message: redactText(error.message),
    stack: error.stack === undefined ? undefined : redactText(error.stack),
  };

  for (const [key, entry] of Object.entries(error)) {
    if (PRE_SCRUBBED_ERROR_KEYS.has(key)) {
      continue;
    }
    result[key] = redactField(key, entry, seen);
  }
  return result;
}

function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (isPassThrough(value)) {
    return value;
  }
  if (seen.has(value)) {
    return CIRCULAR;
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry) => redactValue(entry, seen));
    }
    if (value instanceof Error) {
      return redactError(value, seen);
    }
    return redactProperties(value, seen);
  } finally {
    seen.delete(value);
  }
}

/**
 * Returns a structurally equivalent copy of `value` with every
 * credential-bearing field replaced by `'[REDACTED]'`. Arrays, plain objects,
 * class instances and `Error` objects are all walked; `Date`, `RegExp` and
 * typed arrays keep their identity; reference cycles become `'[Circular]'`.
 * The input is never mutated.
 */
export function redact(value: unknown): unknown {
  return redactValue(value, new WeakSet());
}
