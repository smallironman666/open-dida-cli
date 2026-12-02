import { describe, expect, it } from 'vitest';
import {
  buildTaskAbandon,
  buildTaskAssign,
  buildTaskComplete,
  buildTaskCompleteBatch,
  buildTaskCreate,
  buildTaskMove,
  buildTaskUnassign,
  buildTaskUpdate,
} from '../../src/domains/task';
import { assertProjectExists, verifyTaskFields } from '../../src/http/verify';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport {
  let index = 0;
  return { send: async () => responses[index++] ?? { status: 404, data: null } };
}

describe('task write builders', () => {
  it('builds create, update, complete and abandon specs', () => {
    expect(buildTaskCreate({ title: 'A', projectId: 'p1' })).toEqual({
      method: 'POST',
      path: '/task',
      body: { title: 'A', projectId: 'p1' },
    });
    expect(buildTaskUpdate({ id: 't1', projectId: 'p1', title: 'B' })).toEqual({
      method: 'POST',
      path: '/task/t1',
      body: { id: 't1', projectId: 'p1', title: 'B' },
    });
    expect(buildTaskComplete('p1', 't1')).toEqual({
      method: 'POST',
      path: '/project/p1/task/t1/complete',
    });
    expect(buildTaskAbandon('t1', 'p1')).toEqual({
      method: 'POST',
      path: '/task/t1',
      body: { id: 't1', projectId: 'p1', status: -1 },
    });
  });

  it('builds move, assign and unassign specs', () => {
    const move = { fromProjectId: 'p1', toProjectId: 'p2', taskId: 't1' };
    expect(buildTaskMove(move)).toEqual({
      method: 'POST',
      path: '/task/move',
      body: [move],
    });
    expect(buildTaskAssign({ projectId: 'p1', taskId: 't1', assigneeUsername: 'u' })).toEqual({
      method: 'POST',
      path: '/task/assign',
      body: { projectId: 'p1', taskId: 't1', assigneeUsername: 'u' },
    });
    expect(buildTaskUnassign({ projectId: 'p1', taskId: 't1' })).toEqual({
      method: 'POST',
      path: '/task/unassign',
      body: { projectId: 'p1', taskId: 't1' },
    });
  });
});

describe('write guards', () => {
  it('rejects a missing project before sending', async () => {
    const client = new OpenApiClient(
      'token',
      transportOf([
        { status: 200, data: { userId: 'u42' } },
        { status: 200, data: [{ id: 'p1', name: 'One' }] },
      ]),
    );
    await expect(assertProjectExists(client, 'missing')).rejects.toMatchObject({ code: 'USAGE' });
  });

  it('reports expected and actual values on readback mismatch', async () => {
    const client = new OpenApiClient(
      'token',
      transportOf([
        { status: 200, data: { id: 't1', projectId: 'inboxu42', title: 'A' } },
      ]),
    );
    await expect(
      verifyTaskFields(client, 'p1', 't1', { projectId: 'p1' }),
    ).rejects.toMatchObject({ code: 'API' });
  });

  it('buildTaskCompleteBatch posts the project and ids to the official batch endpoint', () => {
    expect(buildTaskCompleteBatch(['a', 'b'], 'p1')).toEqual({
      method: 'POST',
      path: '/task/completeTasks',
      body: { projectId: 'p1', taskIds: ['a', 'b'] },
    });
    expect(buildTaskCompleteBatch(['a'])).toEqual({
      method: 'POST',
      path: '/task/completeTasks',
      body: { taskIds: ['a'] },
    });
  });
});
