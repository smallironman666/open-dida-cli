import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerSmartList } from '../../src/commands/smart-list';

interface FakeClient {
  request<T>(spec: unknown): Promise<T>;
}

function run(
  args: string[],
  responses: unknown[] = [],
): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  let index = 0;
  const web: FakeClient = {
    request: async <T>(_spec: unknown): Promise<T> => {
      const value = responses[index++];
      return (value ?? {}) as T;
    },
  };
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerSmartList(program, ctx, { web }),
  ];
  return runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stdout: out.join(''), stderr: err.join('') }));
}

describe('smart-list commands', () => {
  it('requires --yes for delete and makes no request', async () => {
    const result = await run(['smart-list', 'delete', '--id', 'sl1', '--json']);

    expect(result.code).toBe(5);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr).error.code).toBe('CONFIRMATION');
  });

  it('smart-list delete fails when the id is still in the web snapshot', async () => {
    const result = await run(
      ['smart-list', 'delete', '--id', 'sl1', '--yes', '--json'],
      [{}, { filters: [{ id: 'sl1' }] }],
    );

    expect(result.code).toBe(3);
    expect(result.stderr).toContain('still readable');
  });

  it('smart-list delete succeeds when the id is gone from the web snapshot', async () => {
    const result = await run(
      ['smart-list', 'delete', '--id', 'sl1', '--yes', '--json'],
      [{}, { filters: [{ id: 'other' }] }],
    );

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.operation).toBe('delete');
  });
});
