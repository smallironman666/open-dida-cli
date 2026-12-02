import { describe, expect, it } from 'vitest';
import { OpenApiClient } from '../../src/http/openapi-client';
import { WebClient } from '../../src/http/web-client';
import type { Transport } from '../../src/http/types';

function transportOf(): Transport {
  return { send: async () => ({ status: 200, data: {} }) };
}

describe('debug output', () => {
  it('writes one redacted request line per call from the official channel', async () => {
    const lines: string[] = [];
    const client = new OpenApiClient('SECRET-TOKEN', transportOf(), (line) => lines.push(line));

    await client.request({ method: 'GET', path: '/project' });

    expect(lines).toEqual(['GET https://api.dida365.com/open/v1/project']);
    expect(lines.join('')).not.toContain('SECRET-TOKEN');
  });

  it('keeps web cookies and csrf values out of the debug lines', async () => {
    const lines: string[] = [];
    const client = new WebClient(
      { t: 'COOKIE-T', csrfToken: 'CSRF-C', device: 'DEVICE-D' },
      transportOf(),
      (line) => lines.push(line),
    );

    await client.request({ method: 'GET', path: '/batch/check/0', query: { t: 'QUERY-T' } });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('GET https://api.dida365.com/api/v2/batch/check/0');
    expect(lines[0]).toContain('t=[REDACTED]');
    expect(lines.join('')).not.toMatch(/COOKIE-T|CSRF-C|DEVICE-D/);
  });
});
