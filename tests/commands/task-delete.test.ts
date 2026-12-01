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

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport & { requests: Array<{ method: string; url: string }> } {
  const requests: Array<{ method: string; url: string }> = [];
  let index = 0;
  return {
    requests,
    send: async (request) => {
      requests.push(request);
      return responses[index++] ?? { status: 404, data: null };
    },
  };
}

describe('task delete', () => {
  it('requires --yes before any request', async () => {
    const transport = transportOf([]);
    const result = await run(['task', 'delete', 'p1', 't1', '--json'], transport);

    expect(result.code).toBe(5);
    expect(JSON.parse(result.stderr).error.code).toBe('CONFIRMATION');
    expect(transport.requests).toHaveLength(0);
  });

  it('reports removed false when the task is still readable', async () => {
    const transport = transportOf([
      { status: 200, data: {} },
      { status: 200, data: { id: 't1', projectId: 'p1', title: 'A' } },
    ]);
    const result = await run(['task', 'delete', 'p1', 't1', '--yes', '--json'], transport);

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.removed).toBe(false);
    expect(JSON.parse(result.stdout).data.note).toContain('abandon');
  });

  it('reports removed true when the readback is 404', async () => {
    const transport = transportOf([
      { status: 200, data: {} },
      { status: 404, data: { message: 'not found' } },
    ]);
    const result = await run(['task', 'delete', 'p1', 't1', '--yes', '--json'], transport);

    expect(JSON.parse(result.stdout).data.removed).toBe(true);
  });
});
