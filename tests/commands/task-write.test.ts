import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerTask } from '../../src/commands/task';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function run(args: string[], transport: Transport): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const client = new OpenApiClient('token', transport);
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerTask(program, ctx, { openapi: client }),
  ];
  return runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stdout: out.join(''), stderr: err.join('') }));
}

function recording(responses: Array<{ status: number; data: unknown }>) {
  const requests: Array<{ method: string; url: string; body?: string }> = [];
  let index = 0;
  const transport: Transport = {
    send: async (request) => {
      requests.push(request);
      return responses[index++] ?? { status: 404, data: null };
    },
  };
  return { transport, requests };
}

describe('task write commands', () => {
  it('task create --dry-run never calls the transport', async () => {
    const { transport, requests } = recording([]);
    const result = await run(
      ['task', 'create', '--title', 'A', '--project', 'p1', '--dry-run', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.dryRun).toBe(true);
    expect(requests).toHaveLength(0);
  });

  it('task abandon sends status -1', async () => {
    const { transport, requests } = recording([
      { status: 200, data: { id: 't1', projectId: 'p1', status: -1 } },
      { status: 200, data: { id: 't1', projectId: 'p1', status: -1 } },
    ]);
    const result = await run(['task', 'abandon', 'p1', 't1', '--json'], transport);

    expect(result.code).toBe(0);
    const post = requests.find((request) => request.method === 'POST' && request.url.endsWith('/task/t1'));
    expect(JSON.parse(post?.body ?? '{}')).toEqual({ id: 't1', projectId: 'p1', status: -1 });
  });

  it('updates a repeating task after reading and merging repeatFlag', async () => {
    const { transport, requests } = recording([
      { status: 200, data: { id: 't1', projectId: 'p1', repeatFlag: 'RRULE:FREQ=DAILY' } },
      { status: 200, data: { id: 't1', projectId: 'p1', title: 'B', repeatFlag: 'RRULE:FREQ=DAILY' } },
      { status: 200, data: { id: 't1', projectId: 'p1', title: 'B', repeatFlag: 'RRULE:FREQ=DAILY' } },
    ]);
    const result = await run(
      ['task', 'update', 't1', '--project', 'p1', '--title', 'B', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    const post = requests.find((request) => request.method === 'POST' && request.url.endsWith('/task/t1'));
    expect(JSON.parse(post?.body ?? '{}').repeatFlag).toBe('RRULE:FREQ=DAILY');
  });

  it('rejects a missing project before creating', async () => {
    const { transport, requests } = recording([
      { status: 200, data: { userId: 'u42' } },
      { status: 200, data: [{ id: 'p1', name: 'One' }] },
    ]);
    const result = await run(
      ['task', 'create', '--title', 'A', '--project', 'missing', '--json'],
      transport,
    );

    expect(result.code).toBe(1);
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('reports API when the created task lands in another project', async () => {
    const { transport } = recording([
      { status: 200, data: { userId: 'u42' } },
      { status: 200, data: [{ id: 'p1', name: 'One' }] },
      { status: 200, data: { id: 't1', projectId: 'inboxu42', title: 'A' } },
      { status: 200, data: { id: 't1', projectId: 'inboxu42', title: 'A' } },
    ]);
    const result = await run(
      ['task', 'create', '--title', 'A', '--project', 'p1', '--json'],
      transport,
    );

    expect(result.code).toBe(3);
    expect(JSON.parse(result.stderr).error.code).toBe('API');
  });

  it('reports malformed --items as USAGE without echoing the value', async () => {
    const { transport, requests } = recording([]);
    const result = await run(
      ['task', 'create', '--title', 'A', '--project', 'p1', '--items', '[bad', '--dry-run', '--json'],
      transport,
    );

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
    expect(result.stderr).not.toContain('[bad');
    expect(requests).toHaveLength(0);
  });

  it('task complete-batch --dry-run prints the official batch request', async () => {
    const { transport, requests } = recording([]);
    const result = await run(
      ['task', 'complete-batch', '--project', 'p1', '--tasks', 'a,b', '--dry-run', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    const request = JSON.parse(result.stdout).data.request;
    expect(request.path).toBe('/task/completeTasks');
    expect(request.body).toEqual({ projectId: 'p1', taskIds: ['a', 'b'] });
    expect(requests).toHaveLength(0);
  });

  it('task complete-batch truncates beyond 50 ids and warns on stderr', async () => {
    const ids = Array.from({ length: 52 }, (_, index) => `t${index}`).join(',');
    const { transport } = recording([]);
    const result = await run(
      ['task', 'complete-batch', '--project', 'p1', '--tasks', ids, '--dry-run', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.request.body.taskIds).toHaveLength(50);
    expect(result.stderr).toContain('50');
  });

  it('task create reports an API error when the read-back tags differ', async () => {
    const { transport } = recording([
      { status: 200, data: { userId: 'u1' } },
      { status: 200, data: [{ id: 'p1' }] },
      { status: 200, data: { id: 't1', projectId: 'p1', tags: ['other'] } },
      { status: 200, data: { id: 't1', projectId: 'p1', tags: ['other'] } },
    ]);
    const result = await run(
      ['task', 'create', '--title', 'A', '--project', 'p1', '--tags', 'work', '--json'],
      transport,
    );

    expect(result.code).toBe(3);
    expect(JSON.parse(result.stderr).error.code).toBe('API');
    expect(result.stderr).toContain('tags');
  });

  it('task complete rejects the response when the read-back status is unchanged', async () => {
    const { transport } = recording([
      { status: 200, data: {} },
      { status: 200, data: { id: 't1', projectId: 'p1', status: 0 } },
    ]);
    const result = await run(['task', 'complete', 'p1', 't1', '--json'], transport);

    expect(result.code).toBe(3);
    expect(JSON.parse(result.stderr).error.code).toBe('API');
    expect(result.stderr).toContain('status');
  });

  it('task complete succeeds when the read-back status is 2', async () => {
    const { transport } = recording([
      { status: 200, data: {} },
      { status: 200, data: { id: 't1', projectId: 'p1', status: 2 } },
    ]);
    const result = await run(['task', 'complete', 'p1', 't1', '--json'], transport);

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.completed).toBe(true);
  });

  it('task abandon rejects the response when the read-back status is not -1', async () => {
    const { transport } = recording([
      { status: 200, data: {} },
      { status: 200, data: { id: 't1', projectId: 'p1', status: 0 } },
    ]);
    const result = await run(['task', 'abandon', 'p1', 't1', '--json'], transport);

    expect(result.code).toBe(3);
    expect(result.stderr).toContain('status');
  });

  it('task create stores an all-day date as 16:00 UTC the previous day', async () => {
    const { transport } = recording([]);
    const result = await run(
      [
        'task',
        'create',
        '--title',
        'A',
        '--project',
        'p1',
        '--all-day',
        '--due-date',
        '2026-01-31',
        '--dry-run',
        '--json',
      ],
      transport,
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.request.body.dueDate).toBe('2026-01-30T16:00:00+0000');
  });

  it('task create leaves an explicit all-day timestamp untouched', async () => {
    const { transport } = recording([]);
    const result = await run(
      [
        'task',
        'create',
        '--title',
        'A',
        '--project',
        'p1',
        '--all-day',
        '--due-date',
        '2026-01-31T09:00:00Z',
        '--dry-run',
        '--json',
      ],
      transport,
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.request.body.dueDate).toBe('2026-01-31T09:00:00Z');
  });

  it('task update sends the new title in the request body', async () => {
    const { transport } = recording([]);
    const result = await run(
      ['task', 'update', 't1', '--project', 'p1', '--title', 'Renamed', '--dry-run', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.request.body).toMatchObject({
      id: 't1',
      projectId: 'p1',
      title: 'Renamed',
    });
  });
});
