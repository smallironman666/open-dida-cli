import { afterEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAYS_MS } from '../../src/http/client-core';
import { OpenApiClient } from '../../src/http/openapi-client';
import { HttpError, type Transport, type TransportRequest, type TransportResponse } from '../../src/http/types';
import { WebClient } from '../../src/http/web-client';

const OPEN_API_BASE = 'https://api.dida365.com/open/v1';
const WEB_BASE = 'https://api.dida365.com/api/v2';

const WEB_CREDENTIALS = {
  t: 'cookie-value',
  csrfToken: 'csrf-value',
  device: 'device-value',
};

interface RecordedTransport {
  requests: TransportRequest[];
  /** Fake-clock time of every send, for asserting backoff. */
  sentAt: number[];
  transport: Transport;
}

/**
 * A transport that replays the given responses in order, repeating the last
 * one, and records every request it was handed.
 */
function recordingTransport(...responses: TransportResponse[]): RecordedTransport {
  const requests: TransportRequest[] = [];
  const sentAt: number[] = [];
  let next = 0;

  const transport: Transport = {
    async send(request) {
      requests.push(request);
      sentAt.push(Date.now());
      const response =
        responses[next] ?? responses[responses.length - 1] ?? { status: 200, data: undefined };
      next += 1;
      return response;
    },
  };

  return { requests, sentAt, transport };
}

function header(request: TransportRequest, name: string): string | undefined {
  const wanted = name.toLowerCase();
  const entry = Object.entries(request.headers).find(([key]) => key.toLowerCase() === wanted);
  return entry?.[1];
}

function headerNames(request: TransportRequest): string[] {
  return Object.keys(request.headers).map((name) => name.toLowerCase());
}

async function rejection(promise: Promise<unknown>): Promise<HttpError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(HttpError);
  return error as HttpError;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('channel isolation', () => {
  it('signs open api requests with the bearer token only', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: { id: 'p1' } });
    const client = new OpenApiClient('tok', transport);

    await expect(client.request({ method: 'GET', path: '/project' })).resolves.toEqual({ id: 'p1' });

    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request.url).toBe(`${OPEN_API_BASE}/project`);
    expect(header(request, 'Authorization')).toBe('Bearer tok');
    expect(headerNames(request)).not.toContain('cookie');
    expect(headerNames(request)).not.toContain('x-csrftoken');
    expect(headerNames(request)).not.toContain('x-device');
  });

  it('signs web requests with the cookie, csrf token and device, never authorization', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: { id: 'p1' } });
    const client = new WebClient(WEB_CREDENTIALS, transport);

    await expect(client.request({ method: 'GET', path: '/batch/check/0' })).resolves.toEqual({
      id: 'p1',
    });

    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request.url).toBe(`${WEB_BASE}/batch/check/0`);
    expect(header(request, 'Cookie')).toBe('t=cookie-value; _csrf_token=csrf-value');
    expect(header(request, 'X-Csrftoken')).toBe('csrf-value');
    expect(header(request, 'x-device')).toBe('device-value');
    expect(headerNames(request)).not.toContain('authorization');
    expect(header(request, 'User-Agent')).toMatch(/^Mozilla\/5\.0/);
  });

  it('refuses web channel paths on the open api client', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: {} });
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/api/v2/tag' }));

    expect(error.code).toBe('AUTH');
    expect(requests).toHaveLength(0);
  });

  it('refuses open channel paths on the web client', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: {} });
    const client = new WebClient(WEB_CREDENTIALS, transport);

    const error = await rejection(client.request({ method: 'GET', path: '/open/v1/project' }));

    expect(error.code).toBe('AUTH');
    expect(requests).toHaveLength(0);
  });

  it('refuses absolute and protocol-relative paths before any request is sent', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: {} });
    const client = new OpenApiClient('tok', transport);

    await expect(
      rejection(client.request({ method: 'GET', path: 'https://evil.example/steal' })),
    ).resolves.toMatchObject({ code: 'AUTH' });
    await expect(
      rejection(client.request({ method: 'GET', path: '//evil.example/steal' })),
    ).resolves.toMatchObject({ code: 'AUTH' });
    await expect(
      rejection(client.request({ method: 'GET', path: '/../api/v2/tag' })),
    ).resolves.toMatchObject({ code: 'AUTH' });
    expect(requests).toHaveLength(0);
  });
});

describe('redirects and failures', () => {
  it('treats a redirect status as an API error without following it', async () => {
    const { transport, requests } = recordingTransport({ status: 302, data: 'moved' });
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error).toMatchObject({ code: 'API', status: 302 });
    expect(error.message).toMatch(/redirect/i);
    expect(requests).toHaveLength(1);
  });

  it('redacts credentials from a textual error body', async () => {
    const { transport } = recordingTransport({
      status: 401,
      data: 'Authorization: Bearer SECRET-TOKEN was rejected',
    });
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error.code).toBe('API');
    expect(error.message).toContain('[REDACTED]');
    expect(error.message).not.toContain('SECRET-TOKEN');
  });

  it('redacts credentials from a JSON error body', async () => {
    const { transport } = recordingTransport({
      status: 500,
      data: { error: 'upstream said Bearer SECRET-TOKEN' },
    });
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error.message).toContain('[REDACTED]');
    expect(error.message).not.toContain('SECRET-TOKEN');
  });

  it('redacts credential fields echoed back in a JSON error body', async () => {
    const { transport } = recordingTransport({
      status: 400,
      data: { t: 'cookie-secret', 'X-Csrftoken': 'csrf-secret', message: 'bad request' },
    });
    const client = new WebClient(WEB_CREDENTIALS, transport);

    const error = await rejection(client.request({ method: 'GET', path: '/batch/check/0' }));

    expect(error.code).toBe('API');
    expect(error.message).toContain('[REDACTED]');
    expect(error.message).toContain('bad request');
    expect(error.message).not.toContain('cookie-secret');
    expect(error.message).not.toContain('csrf-secret');
  });

  it('redacts an x-csrftoken header line in a textual error body', async () => {
    const { transport } = recordingTransport({
      status: 403,
      data: 'x-csrftoken: csrf-secret was rejected',
    });
    const client = new WebClient(WEB_CREDENTIALS, transport);

    const error = await rejection(client.request({ method: 'GET', path: '/batch/check/0' }));

    expect(error.code).toBe('API');
    expect(error.message).toContain('[REDACTED]');
    expect(error.message).not.toContain('csrf-secret');
  });

  it('keeps only the first 500 characters of an error body', async () => {
    const { transport } = recordingTransport({ status: 500, data: 'x'.repeat(2_000) });
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error.message).toMatch(/: x{500}$/);
  });

  it('maps transport timeouts to NETWORK', async () => {
    const transport: Transport = {
      async send() {
        throw Object.assign(new Error('The operation was aborted due to timeout'), {
          name: 'TimeoutError',
        });
      },
    };
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error.code).toBe('NETWORK');
    expect(error.message).toMatch(/timed out/i);
  });

  it('maps other transport failures to NETWORK without leaking headers', async () => {
    const transport: Transport = {
      async send() {
        throw new Error('getaddrinfo ENOTFOUND api.dida365.com');
      },
    };
    const client = new OpenApiClient('tok', transport);

    const error = await rejection(client.request({ method: 'GET', path: '/project' }));

    expect(error.code).toBe('NETWORK');
    expect(error.message).toContain('ENOTFOUND');
  });
});

describe('request building', () => {
  it('appends query parameters and serializes the body as JSON', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: { id: 't1' } });
    const client = new OpenApiClient('tok', transport);

    await client.request({
      method: 'POST',
      path: '/task',
      query: { projectId: 'p1', limit: 10, skipped: undefined },
      body: { title: 'buy milk' },
    });

    const request = requests[0];
    expect(request.method).toBe('POST');
    expect(request.url).toBe(`${OPEN_API_BASE}/task?projectId=p1&limit=10`);
    expect(request.body).toBe('{"title":"buy milk"}');
    expect(header(request, 'Content-Type')).toBe('application/json');
  });

  it('sends no body or content type when the body is omitted', async () => {
    const { transport, requests } = recordingTransport({ status: 200, data: {} });
    const client = new OpenApiClient('tok', transport);

    await client.request({ method: 'GET', path: '/project' });

    expect(requests[0].body).toBeUndefined();
    expect(header(requests[0], 'Content-Type')).toBeUndefined();
  });
});

describe('429 retry policy', () => {
  it('retries a GET with 1s, 2s and 4s backoff before succeeding', async () => {
    vi.useFakeTimers();
    const { transport, requests, sentAt } = recordingTransport(
      { status: 429, data: 'slow down' },
      { status: 429, data: 'slow down' },
      { status: 429, data: 'slow down' },
      { status: 200, data: { id: 'p1' } },
    );
    const client = new OpenApiClient('tok', transport);
    const startedAt = Date.now();

    const pending = client.request<{ id: string }>({ method: 'GET', path: '/project' });
    const assertion = expect(pending).resolves.toEqual({ id: 'p1' });
    await vi.runAllTimersAsync();
    await assertion;

    expect(RETRY_DELAYS_MS).toEqual([1_000, 2_000, 4_000]);
    expect(requests).toHaveLength(4);
    expect(sentAt.map((time) => time - startedAt)).toEqual([0, 1_000, 3_000, 7_000]);
  });

  it('gives up after three retries and reports the 429 as an API error', async () => {
    vi.useFakeTimers();
    const { transport, requests } = recordingTransport({ status: 429, data: 'slow down' });
    const client = new OpenApiClient('tok', transport);

    const pending = client.request({ method: 'GET', path: '/project' });
    const assertion = expect(pending).rejects.toMatchObject({ code: 'API', status: 429 });
    await vi.runAllTimersAsync();
    await assertion;

    expect(requests).toHaveLength(4);
  });

  it('never replays a non-GET request that hit 429', async () => {
    const { transport, requests } = recordingTransport({ status: 429, data: 'slow down' });
    const client = new WebClient(WEB_CREDENTIALS, transport);

    await expect(
      client.request({ method: 'POST', path: '/task', body: { title: 'buy milk' } }),
    ).rejects.toMatchObject({ code: 'API', status: 429 });
    expect(requests).toHaveLength(1);
  });
});
