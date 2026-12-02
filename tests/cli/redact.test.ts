import { describe, expect, it } from 'vitest';
import { redact, redactText } from '../../src/cli/redact';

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

  it('redacts credential values under plain token, password and api key names', () => {
    const result = redact({
      token: 'a',
      access_token: 'b',
      password: 'c',
      api_key: 'd',
      apikey: 'e',
      title: 'keep',
    });

    expect(result).toEqual({
      token: REDACTED,
      access_token: REDACTED,
      password: REDACTED,
      api_key: REDACTED,
      apikey: REDACTED,
      title: 'keep',
    });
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

  it('leaves primitives and null untouched', () => {
    expect(redact('plain')).toBe('plain');
    expect(redact(42)).toBe(42);
    expect(redact(null)).toBeNull();
    expect(redact(undefined)).toBeUndefined();
    expect(redact(true)).toBe(true);
  });

  it('keeps dates, regular expressions and byte arrays identical', () => {
    const when = new Date('2026-12-01T00:00:00.000Z');
    const pattern = /t=([^;]+)/g;
    const buffer = Buffer.from('secret');
    const bytes = new Uint8Array([1, 2, 3]);

    expect(redact(when)).toBe(when);
    expect(redact(pattern)).toBe(pattern);
    expect(redact(buffer)).toBe(buffer);
    expect(redact(bytes)).toBe(bytes);
  });

  it('redacts credentials carried by an Error without losing its diagnosis', () => {
    const error = Object.assign(new Error('request failed'), {
      config: { headers: { Authorization: 'Bearer secret', Cookie: 't=secret' } },
    });

    const result = redact(error) as Record<string, unknown>;

    expect(result).toMatchObject({
      name: 'Error',
      message: 'request failed',
      config: { headers: { Authorization: REDACTED, Cookie: REDACTED } },
    });
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('redacts own enumerable properties of a non-plain object into a plain copy', () => {
    const instance = Object.assign(Object.create({ inherited: 'keep' }), {
      Authorization: 'Bearer x',
      id: 1,
    });

    const result = redact(instance);

    expect(result).toEqual({ Authorization: REDACTED, id: 1 });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  it('returns objects without own enumerable properties as they are', () => {
    const empty = new Map([['authorization', 'Bearer x']]);

    expect(redact(empty)).toBe(empty);
  });

  it('marks circular references instead of overflowing the stack', () => {
    const input: Record<string, unknown> = {
      id: '1',
      headers: { Authorization: 'Bearer secret' },
    };
    input.self = input;

    const result = redact(input) as Record<string, unknown>;

    expect(result.id).toBe('1');
    expect(result.self).toBe('[Circular]');
    expect((result.headers as Record<string, unknown>).Authorization).toBe(REDACTED);
  });

  it('does not mutate the input', () => {
    const input = { Authorization: 'Bearer x', nested: { Cookie: 'sid=1' } };
    const snapshot = structuredClone(input);

    redact(input);

    expect(input).toEqual(snapshot);
  });

  it('scrubs credentials embedded in an Error message', () => {
    const error = new Error('failed https://x/open/v1/tag?token=abc&t=def');

    const result = redact(error) as Record<string, unknown>;

    expect(String(result.message)).toContain('?token=[REDACTED]');
    expect(JSON.stringify(result)).not.toContain('abc');
    expect(JSON.stringify(result)).not.toContain('def');
  });

  it('scrubs credentials in url-like fields', () => {
    const result = redact({
      config: { url: 'https://x?api_key=k' },
      link: { href: 'https://x?access_token=z' },
    }) as Record<string, Record<string, string>>;

    expect(result.config.url).toBe('https://x?api_key=[REDACTED]');
    expect(result.link.href).toBe('https://x?access_token=[REDACTED]');
    expect(JSON.stringify(result)).not.toContain('api_key=k');
    expect(JSON.stringify(result)).not.toContain('access_token=z');
  });

  it('does not let enumerable message or stack overwrite the scrubbed values', () => {
    const error = new Error();
    error.message = 'failed https://x?token=SECRET123';
    error.name = 'Legacy';
    delete error.stack;
    error.stack = 'at legacy https://x?token=SECRET456';

    // ES5-style errors expose message/stack as own enumerable properties.
    expect(Object.keys(error)).toEqual(expect.arrayContaining(['message', 'stack', 'name']));

    const result = redact(error) as Record<string, unknown>;

    expect(String(result.message)).toContain('token=[REDACTED]');
    expect(String(result.message)).not.toContain('SECRET123');
    expect(String(result.stack)).toContain('token=[REDACTED]');
    expect(String(result.stack)).not.toContain('SECRET456');
    expect(result.name).toBe('Legacy');
  });

  it('leaves ordinary text values untouched', () => {
    expect(redact({ title: 'token=abc 是什么' })).toEqual({ title: 'token=abc 是什么' });
  });
});

describe('redactText', () => {
  it('redacts authorization headers and bare bearer tokens', () => {
    expect(redactText('Authorization: Bearer xyz')).toBe('Authorization: [REDACTED]');
    expect(redactText('sent Bearer abc.def now')).toBe('sent Bearer [REDACTED] now');
  });

  it('redacts cookie and device header lines', () => {
    expect(redactText('Cookie: t=abc; theme=dark')).toBe('Cookie: [REDACTED]');
    expect(redactText('x-device: dev-123')).toBe('x-device: [REDACTED]');
  });

  it('redacts credential query parameters while keeping the url readable', () => {
    expect(redactText('https://x.a/v1/tag?token=abc&t=def&page=2')).toBe(
      'https://x.a/v1/tag?token=[REDACTED]&t=[REDACTED]&page=2',
    );
    expect(redactText('x?_csrf_token=c&apikey=k')).toBe('x?_csrf_token=[REDACTED]&apikey=[REDACTED]');
  });

  it('leaves plain prose alone', () => {
    expect(redactText('the tag is due tomorrow')).toBe('the tag is due tomorrow');
    expect(redactText('')).toBe('');
  });
});
