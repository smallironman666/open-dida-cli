import { describe, expect, it } from 'vitest';
import type { Transport } from '../../src/http/types';
import {
  buildInboxData,
  buildProjectData,
  buildProjectGet,
  listProjectsWithInbox,
  resolveInboxId,
} from '../../src/domains/inbox';
import { OpenApiClient } from '../../src/http/openapi-client';

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport & { requests: string[] } {
  const requests: string[] = [];
  return {
    requests,
    send: async (request) => {
      requests.push(request.url);
      return responses[requests.length - 1] ?? { status: 404, data: null };
    },
  };
}

describe('inbox domain', () => {
  it('reads the inbox alias and caches the real project id from its tasks', async () => {
    const transport = transportOf([
      { status: 200, data: { tasks: [{ id: 't1', projectId: 'inboxu42' }] } },
    ]);
    const client = new OpenApiClient('token', transport);

    await expect(resolveInboxId(client)).resolves.toBe('inboxu42');
    await expect(resolveInboxId(client)).resolves.toBe('inboxu42');
    expect(transport.requests).toEqual([
      'https://api.dida365.com/open/v1/project/inbox/data',
    ]);
  });

  it('keeps the alias when the Inbox is empty', async () => {
    const transport = transportOf([{ status: 200, data: { tasks: [] } }]);
    const client = new OpenApiClient('token', transport);

    await expect(resolveInboxId(client)).resolves.toBe('inbox');
  });

  it('prefers an injected id over the alias', async () => {
    const transport = transportOf([{ status: 200, data: { tasks: [] } }]);
    const client = new OpenApiClient('token', transport);

    await expect(resolveInboxId(client, { envInboxId: 'inbox0' })).resolves.toBe('inbox0');
    expect(transport.requests).toEqual([
      'https://api.dida365.com/open/v1/project/inbox0/data',
    ]);
  });

  it('fails with AUTH when no inbox candidate is readable', async () => {
    const transport = transportOf([]);
    const client = new OpenApiClient('token', transport);

    await expect(resolveInboxId(client)).rejects.toMatchObject({ code: 'AUTH' });
  });

  it('builds request specs for project get/data and inbox data', () => {
    expect(buildProjectGet('p1')).toEqual({ method: 'GET', path: '/project/p1' });
    expect(buildProjectData('p1')).toEqual({ method: 'GET', path: '/project/p1/data' });
    expect(buildInboxData('inboxu42')).toEqual({ method: 'GET', path: '/project/inboxu42/data' });
  });

  it('appends Inbox to project list and deduplicates by id', async () => {
    const transport = transportOf([
      { status: 200, data: { tasks: [{ id: 't1', projectId: 'inboxu42' }] } },
      { status: 200, data: [{ id: 'p1', name: 'One' }] },
    ]);
    const client = new OpenApiClient('token', transport);
    const projects = await listProjectsWithInbox(client);

    expect(projects).toEqual([
      { id: 'p1', name: 'One' },
      { id: 'inboxu42', name: 'Inbox', inbox: true },
    ]);
  });

  it('does not duplicate an Inbox entry already present in the payload', async () => {
    const transport = transportOf([
      { status: 200, data: { tasks: [{ id: 't1', projectId: 'inboxu42' }] } },
      { status: 200, data: [{ id: 'p1', name: 'One' }, { id: 'inboxu42', name: '' }] },
    ]);
    const client = new OpenApiClient('token', transport);

    await expect(listProjectsWithInbox(client)).resolves.toEqual([
      { id: 'p1', name: 'One' },
      { id: 'inboxu42', name: 'Inbox', inbox: true },
    ]);
  });
});
