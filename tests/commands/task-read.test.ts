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

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport {
  let index = 0;
  return { send: async () => responses[index++] ?? { status: 404, data: null } };
}

describe('task read commands', () => {
  it('task get trims the output fields', async () => {
    const result = await run(
      ['task', 'get', 'p1', 't1', '--json'],
      transportOf([
        {
          status: 200,
          data: { id: 't1', title: 'A', projectId: 'p1', status: 0, dueDate: '2026-01-01', tags: ['x'], content: 'hidden' },
        },
      ]),
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data).toEqual({
      id: 't1',
      title: 'A',
      projectId: 'p1',
      status: 0,
      dueDate: '2026-01-01',
      tags: ['x'],
    });
  });

  it('rejects an invalid date with USAGE', async () => {
    const result = await run(
      ['task', 'completed', '--start-date', '01/01/2026', '--json'],
      transportOf([]),
    );

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
  });

  it('does not echo the rejected date value', async () => {
    const result = await run(
      ['task', 'completed', '--start-date', 'token=SECRET', '--json'],
      transportOf([]),
    );

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
    expect(result.stderr).not.toContain('SECRET');
  });
});
