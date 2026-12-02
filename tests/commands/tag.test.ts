import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerTag } from '../../src/commands/tag';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function run(args: string[], transport: Transport): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const client = new OpenApiClient('token', transport);
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerTag(program, ctx, { openapi: client }),
  ];
  return runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stdout: out.join(''), stderr: err.join('') }));
}

function recording(): Transport & { requests: unknown[] } {
  const requests: unknown[] = [];
  return {
    requests,
    send: async (request) => {
      requests.push(request);
      return { status: 200, data: {} };
    },
  };
}

describe('tag commands', () => {
  it('requires --yes for delete and makes no request', async () => {
    const transport = recording();
    const result = await run(['tag', 'delete', '--name', 'work', '--json'], transport);

    expect(result.code).toBe(5);
    expect(JSON.parse(result.stderr).error.code).toBe('CONFIRMATION');
    expect(transport.requests).toHaveLength(0);
  });

  it('uses the scope-specific warning for scope 1', async () => {
    const result = await run(
      ['tag', 'delete', '--name', 'work', '--scope', '1', '--json'],
      recording(),
    );
    expect(JSON.parse(result.stderr).error.message).toContain('保留标签记录');
  });

  it('creates a tag with the normalized body', async () => {
    const transport = recording();
    const result = await run(
      ['tag', 'create', '--name', 'Work', '--label', 'Work', '--json'],
      transport,
    );

    expect(result.code).toBe(0);
    expect(transport.requests).toHaveLength(1);
  });

  it('requires --yes for merge and makes no request', async () => {
    const transport = recording();
    const result = await run(['tag', 'merge', '--from', 'A', '--to', 'B', '--json'], transport);

    expect(result.code).toBe(5);
    expect(JSON.parse(result.stderr).error.code).toBe('CONFIRMATION');
    expect(transport.requests).toHaveLength(0);
  });
});
