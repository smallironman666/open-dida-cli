import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerSmartList } from '../../src/commands/smart-list';

function run(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerSmartList(program, ctx, {}),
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
});
