import { describe, expect, it } from 'vitest';
import { redact } from '../../src/cli/redact';

const REDACTED = '[REDACTED]';

describe('redact', () => {
  it('redacts the credential keys from the task contract', () => {
    const input = { Authorization: 'Bearer x', Cookie: 't=y', nested: { csrf: 'z' } };

    expect(redact(input)).toEqual({
      Authorization: REDACTED,
      Cookie: REDACTED,
      nested: { csrf: REDACTED },
    });
  });

  it('redacts every documented key case-insensitively', () => {
    const result = redact({
      authorization: 'a',
      AUTHORIZATION: 'b',
      cookie: 'c',
      Cookie: 'd',
      'x-csrftoken': 'e',
      'X-CSRFToken': 'f',
      t: 'g',
      T: 'h',
      _csrf_token: 'i',
      csrfToken: 'j',
      CSRFTOKEN: 'k',
      device: 'l',
      Device: 'm',
    });

    expect(Object.values(result as Record<string, unknown>)).toEqual(
      Array.from({ length: 13 }, () => REDACTED),
    );
  });

  it('matches whole key names, so ordinary keys containing t survive', () => {
    const input = {
      title: 'buy milk',
      text: 'note body',
      tag: 'work',
      total: 3,
      status: 'open',
      t: 'secret',
    };

    expect(redact(input)).toEqual({
      title: 'buy milk',
      text: 'note body',
      tag: 'work',
      total: 3,
      status: 'open',
      t: REDACTED,
    });
  });

  it('walks nested objects and arrays without changing the shape', () => {
    const input = {
      list: [{ id: '1', t: 'secret' }, { id: '2', headers: { Cookie: 'sid=1' } }],
      meta: { count: 2, device: 'dev' },
    };

    expect(redact(input)).toEqual({
      list: [{ id: '1', t: REDACTED }, { id: '2', headers: { Cookie: REDACTED } }],
      meta: { count: 2, device: REDACTED },
    });
  });

  it('leaves primitives, null and non-plain objects untouched', () => {
    const when = new Date('2026-12-01T00:00:00.000Z');

    expect(redact('plain')).toBe('plain');
    expect(redact(42)).toBe(42);
    expect(redact(null)).toBeNull();
    expect(redact(undefined)).toBeUndefined();
    expect(redact(true)).toBe(true);
    expect(redact(when)).toBe(when);
  });

  it('does not mutate the input', () => {
    const input = { Authorization: 'Bearer x', nested: { Cookie: 'sid=1' } };
    const snapshot = structuredClone(input);

    redact(input);

    expect(input).toEqual(snapshot);
  });
});
