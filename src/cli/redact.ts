const REDACTED = '[REDACTED]';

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
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (!isPlainObject(value)) {
    return value;
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : redactValue(entry);
  }
  return result;
}

/**
 * Returns a structurally identical copy of `value` with every credential-bearing
 * field replaced by `'[REDACTED]'`. The input is never mutated.
 */
export function redact(value: unknown): unknown {
  return redactValue(value);
}
