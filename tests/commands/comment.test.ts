import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerTask } from '../../src/commands/task';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function run(args: string[], transport: Transport): Promise<{ code: number; stderr: string }> {
  const err: string[] = [];
  const client = new OpenApiClient('token', transport);
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerTask(program, ctx, { openapi: client }),
  ];
  return runCli(args, {
    stdout: { write: () => undefined },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stderr: err.join('') }));
}

const transport: Transport & { requests: unknown[] } = {
  requests: [],
  send: async (request) => {
    transport.requests.push(request);
    return { status: 200, data: {} };
  },
};

describe('comment commands', () => {
  it('rejects an empty comment content', async () => {
    const result = await run(
      ['task', 'comment', 'add', 'p1', 't1', '--content', ' ', '--json'],
      transport,
    );
    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
  });

  it('requires --yes for delete', async () => {
    transport.requests = [];
    const result = await run(
      ['task', 'comment', 'delete', 'p1', 't1', 'c1', '--json'],
      transport,
    );
    expect(result.code).toBe(5);
    expect(transport.requests).toHaveLength(0);
  });
});
