import { describe, expect, it } from 'vitest';
import {
  buildProjectTasks,
  buildTaskCompleted,
  buildTaskFilter,
  buildTaskGet,
  buildTaskSearch,
  listAllTasks,
} from '../../src/domains/task';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport {
  let index = 0;
  return {
    send: async () => responses[index++] ?? { status: 404, data: null },
  };
}

describe('task read builders', () => {
  it('builds task and project task reads', () => {
    expect(buildTaskGet('p1', 't1')).toEqual({
      method: 'GET',
      path: '/project/p1/task/t1',
    });
    expect(buildProjectTasks('p1')).toEqual({ method: 'GET', path: '/project/p1/data' });
  });

  it('builds search, filter and completed bodies', () => {
    expect(
      buildTaskSearch({
        keywords: 'report',
        projectIds: ['p1'],
        startDate: '2026-01-01',
        endDate: '2026-01-31',
      }),
    ).toEqual({
      method: 'POST',
      path: '/task/search',
      body: {
        keywords: 'report',
        projectIds: ['p1'],
        dueFrom: '2026-01-01',
        dueTo: '2026-01-31',
      },
    });
    expect(buildTaskFilter({ projectIds: ['p1'], priority: [5] })).toEqual({
      method: 'POST',
      path: '/task/filter',
      body: { projectIds: ['p1'], priority: [5] },
    });
    expect(buildTaskCompleted({ from: '2026-01-01', to: '2026-01-31', projectIds: ['p1'] }))
      .toEqual({
        method: 'POST',
        path: '/task/completed',
        body: { projectIds: ['p1'], startDate: '2026-01-01', endDate: '2026-01-31' },
      });
  });
});

describe('listAllTasks', () => {
  it('merges projects with Inbox and deduplicates task ids', async () => {
    const client = new OpenApiClient(
      'token',
      transportOf([
        { status: 200, data: { userId: 'u42' } },
        { status: 200, data: [{ id: 'p1', name: 'One' }] },
        { status: 200, data: { tasks: [{ id: 't1', projectId: 'p1', title: 'A' }] } },
        { status: 200, data: { tasks: [{ id: 't1', projectId: 'p1', title: 'A' }, { id: 't2', projectId: 'inboxu42', title: 'B' }] } },
      ]),
    );

    await expect(listAllTasks(client)).resolves.toEqual([
      { id: 't1', projectId: 'p1', title: 'A' },
      { id: 't2', projectId: 'inboxu42', title: 'B' },
    ]);
  });
});
