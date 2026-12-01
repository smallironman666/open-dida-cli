import { describe, expect, it, vi } from 'vitest';
import { FetchTransport, REQUEST_TIMEOUT_MS } from '../../src/http/fetch-transport';
import type { TransportRequest } from '../../src/http/types';

const REQUEST: TransportRequest = {
  method: 'GET',
  url: 'https://api.dida365.com/open/v1/project',
  headers: { Authorization: 'Bearer tok' },
};

function stubFetch(body: string | null, init: { status?: number; contentType?: string } = {}) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = vi.fn(async (url: string | URL | Request, requestInit?: RequestInit) => {
    calls.push({ url: String(url), init: requestInit ?? {} });
    const headers = new Headers();
    if (init.contentType !== undefined) {
      headers.set('content-type', init.contentType);
    }
    return new Response(body, { status: init.status ?? 200, headers });
  });
  return { impl: impl as unknown as typeof fetch, calls, spy: impl };
}

describe('FetchTransport', () => {
  it('sends the request with manual redirects and a timeout signal', async () => {
    const { impl, calls } = stubFetch('{"id":"p1"}', { contentType: 'application/json' });
    const transport = new FetchTransport(impl);

    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    try {
      await expect(transport.send(REQUEST)).resolves.toEqual({
        status: 200,
        data: { id: 'p1' },
      });
      expect(timeoutSpy).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    } finally {
      timeoutSpy.mockRestore();
    }

    expect(REQUEST_TIMEOUT_MS).toBe(30_000);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: REQUEST.url,
      init: {
        method: 'GET',
        headers: REQUEST.headers,
        redirect: 'manual',
        body: undefined,
      },
    });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns raw text when the body is not JSON', async () => {
    const { impl } = stubFetch('not json', { contentType: 'text/plain' });
    const transport = new FetchTransport(impl);

    await expect(transport.send(REQUEST)).resolves.toEqual({ status: 200, data: 'not json' });
  });

  it('returns undefined data for a 204 response', async () => {
    const { impl } = stubFetch(null, { status: 204 });
    const transport = new FetchTransport(impl);

    await expect(transport.send(REQUEST)).resolves.toEqual({ status: 204, data: undefined });
  });

  it('passes a request body through untouched', async () => {
    const { impl, calls } = stubFetch('{}', { contentType: 'application/json' });
    const transport = new FetchTransport(impl);

    await transport.send({ ...REQUEST, method: 'POST', body: '{"title":"x"}' });

    expect(calls[0].init.body).toBe('{"title":"x"}');
    expect(calls[0].init.method).toBe('POST');
  });

  it('lets transport failures propagate', async () => {
    const impl = (async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    const transport = new FetchTransport(impl);

    await expect(transport.send(REQUEST)).rejects.toThrow('network down');
  });
});
