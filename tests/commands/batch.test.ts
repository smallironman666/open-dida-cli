import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerBatch } from '../../src/commands/batch';
import { OpenApiClient } from '../../src/http/openapi-client';
import type { Transport } from '../../src/http/types';

function run(
  args: string[],
  transport?: Transport,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const registrars: CommandRegistrar[] = [
    (program, ctx) =>
      registerBatch(
        program,
        ctx,
        transport === undefined ? {} : { openapi: new OpenApiClient('token', transport) },
      ),
  ];
  return runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stdout: out.join(''), stderr: err.join('') }));
}

describe('batch commands', () => {
  it('reports an unparseable file as USAGE without echoing its content', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'bad.json');
    writeFileSync(file, 'token=abcdefghijklmnop', 'utf8');

    const result = await run(['batch', 'create', '--file', file, '--json']);

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
    expect(result.stderr).not.toContain('abcdefghijklmnop');
  });

  it('reports a non-array file as USAGE', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'obj.json');
    writeFileSync(file, '{"title":"x"}', 'utf8');

    const result = await run(['batch', 'create', '--file', file, '--json']);

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
  });

  it('rejects more items than the limit even in dry-run', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'many.json');
    const items = Array.from({ length: 51 }, (_, index) => ({
      title: `t${index}`,
      projectId: 'p1',
    }));
    writeFileSync(file, JSON.stringify(items), 'utf8');

    const result = await run(['batch', 'create', '--file', file, '--dry-run', '--json']);

    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).error.code).toBe('USAGE');
    expect(JSON.parse(result.stderr).error.message).toContain('exceeds the limit');
  });

  it('requires --yes before the dry-run branch and makes no request', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'ok.json');
    writeFileSync(file, JSON.stringify([{ title: 't', projectId: 'p1' }]), 'utf8');

    const result = await run(['batch', 'create', '--file', file, '--dry-run', '--json']);

    expect(result.code).toBe(5);
    expect(JSON.parse(result.stderr).error.code).toBe('CONFIRMATION');
  });

  it('accepts --yes and then prints the dry-run requests', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'ok.json');
    writeFileSync(file, JSON.stringify([{ title: 't', projectId: 'p1' }]), 'utf8');

    const result = await run(['batch', 'create', '--file', file, '--yes', '--dry-run', '--json']);

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data.requests).toHaveLength(1);
  });

  it('batch create reads every task back and reports a title mismatch', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'odida-batch-')), 'one.json');
    writeFileSync(file, JSON.stringify([{ title: 'wanted', projectId: 'p1' }]), 'utf8');
    const responses = [
      { status: 200, data: { userId: 'u1' } },
      { status: 200, data: [{ id: 'p1' }] },
      { status: 200, data: { id: 't1', projectId: 'p1', title: 'wanted' } },
      { status: 200, data: { id: 't1', projectId: 'p1', title: 'other' } },
    ];
    let index = 0;
    const transport: Transport = {
      send: async () => responses[index++] ?? { status: 404, data: null },
    };

    const result = await run(['batch', 'create', '--file', file, '--yes', '--json'], transport);

    expect(result.code).toBe(0);
    const envelope = JSON.parse(result.stdout);
    expect(envelope.meta.failed).toBe(1);
    expect(envelope.data[0].ok).toBe(false);
    expect(envelope.data[0].error).toContain('title');
    expect(index).toBe(4);
  });
});
