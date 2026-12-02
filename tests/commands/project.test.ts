import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';
import { registerProject } from '../../src/commands/project';
import type { Transport } from '../../src/http/types';
import { OpenApiClient } from '../../src/http/openapi-client';

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(args: string[], transport: Transport): Promise<RunResult> {
  const out: string[] = [];
  const err: string[] = [];
  const client = new OpenApiClient('token', transport);
  const registrars: CommandRegistrar[] = [
    (program, ctx) => registerProject(program, ctx, { client }),
  ];
  return runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  }).then((code) => ({ code, stdout: out.join(''), stderr: err.join('') }));
}

function transportOf(responses: Array<{ status: number; data: unknown }>): Transport & {
  requests: string[];
} {
  const requests: string[] = [];
  return {
    requests,
    send: async (request) => {
      requests.push(request.url);
      return responses[requests.length - 1] ?? { status: 404, data: null };
    },
  };
}

describe('project and inbox commands', () => {
  it('project list --json appends Inbox and reports meta.inboxId', async () => {
    const transport = transportOf([
      { status: 200, data: { userId: 'u42' } },
      { status: 200, data: [{ id: 'p1', name: 'One' }] },
    ]);
    const result = await run(['project', 'list', '--json'], transport);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    const envelope = JSON.parse(result.stdout);
    expect(envelope.meta).toEqual({ inboxId: 'inboxu42' });
    expect(envelope.data).toEqual([
      { id: 'p1', name: 'One' },
      { id: 'inboxu42', name: 'Inbox', inbox: true },
    ]);
    expect(transport.requests).not.toContain(
      'https://api.dida365.com/open/v1/project/inbox/data',
    );
  });

  it('inbox tasks reads the inbox data endpoint', async () => {
    const transport = transportOf([
      { status: 200, data: { userId: 'u42' } },
      { status: 200, data: { tasks: [{ id: 't1' }] } },
    ]);
    const result = await run(['inbox', 'tasks', '--json'], transport);

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).data).toEqual({ tasks: [{ id: 't1' }] });
    expect(transport.requests[1]).toBe(
      'https://api.dida365.com/open/v1/project/inboxu42/data',
    );
  });

  it('project get and project data read their endpoints', async () => {
    const transport = transportOf([
      { status: 200, data: { id: 'p1' } },
      { status: 200, data: { project: { id: 'p1' }, tasks: [] } },
    ]);

    expect((await run(['project', 'get', 'p1'], transport)).code).toBe(0);
    expect((await run(['project', 'data', 'p1'], transport)).code).toBe(0);
    expect(transport.requests).toEqual([
      'https://api.dida365.com/open/v1/project/p1',
      'https://api.dida365.com/open/v1/project/p1/data',
    ]);
  });

  it('falls back to the injected inbox id when the profile has no user id', async () => {
    const transport = transportOf([
      { status: 200, data: {} },
      { status: 200, data: { tasks: [] } },
    ]);
    const out: string[] = [];
    const err: string[] = [];
    const client = new OpenApiClient('token', transport);
    const registrars: CommandRegistrar[] = [
      (program, ctx) => registerProject(program, ctx, { client, envInboxId: 'inbox0' }),
    ];
    const code = await runCli(['inbox', 'tasks', '--json'], {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
      registrars,
    });

    expect(code).toBe(0);
    expect(JSON.parse(out.join('')).meta).toEqual({ inboxId: 'inbox0' });
    expect(err.join('')).toBe('');
  });

  it('reports AUTH when neither profile nor injection yields an inbox id', async () => {
    const transport = transportOf([{ status: 200, data: {} }]);
    const result = await run(['inbox', 'tasks', '--json'], transport);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr).error.code).toBe('AUTH');
  });

  it('project delete without --yes writes one CONFIRMATION envelope and exits 5', async () => {
    const result = await run(['project', 'delete', 'p1', '--json'], transportOf([]));

    expect(result.code).toBe(5);
    expect(result.stdout).toBe('');
    const envelopes = result.stderr
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('{'));
    expect(envelopes).toHaveLength(1);
    expect(JSON.parse(envelopes[0]).error.code).toBe('CONFIRMATION');
  });

  it('project list without a stored token exits 2 with a single AUTH envelope', async () => {
    const originalHome = process.env.HOME;
    const originalToken = process.env.DIDA365_TOKEN;
    const out: string[] = [];
    const err: string[] = [];
    const registrars: CommandRegistrar[] = [
      (program, ctx) => registerProject(program, ctx, {}),
    ];
    try {
      process.env.HOME = mkdtempSync(join(tmpdir(), 'odida-auth-'));
      delete process.env.DIDA365_TOKEN;
      const code = await runCli(['project', 'list', '--json'], {
        stdout: { write: (chunk: string) => out.push(chunk) },
        stderr: { write: (chunk: string) => err.push(chunk) },
        registrars,
      });

      expect(code).toBe(2);
      expect(out.join('')).toBe('');
      const envelopes = err
        .join('')
        .trim()
        .split('\n')
        .filter((line) => line.startsWith('{'));
      expect(envelopes).toHaveLength(1);
      expect(JSON.parse(envelopes[0]).error.code).toBe('AUTH');
    } finally {
      if (originalHome === undefined) delete process.env.HOME;
      else process.env.HOME = originalHome;
      if (originalToken === undefined) delete process.env.DIDA365_TOKEN;
      else process.env.DIDA365_TOKEN = originalToken;
    }
  });

  it('project in-all --dry-run prints the request without reading the web snapshot', async () => {
    const out: string[] = [];
    const err: string[] = [];
    const specs: unknown[] = [];
    const registrars: CommandRegistrar[] = [
      (program, ctx) =>
        registerProject(program, ctx, {
          client: new OpenApiClient('token', transportOf([])),
          web: {
            request: async (spec) => {
              specs.push(spec);
              return { projectProfiles: [] };
            },
          },
        }),
    ];
    const code = await runCli(['project', 'in-all', 'p1', '--yes', '--dry-run', '--json'], {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
      registrars,
    });

    expect(code).toBe(0);
    expect(specs).toHaveLength(0);
    const envelope = JSON.parse(out.join(''));
    expect(envelope.data.request.method).toBe('POST');
    expect(envelope.data.request.path).toBe('/batch/project');
    expect(envelope.data.request.body.id).toBe('p1');
  });

  it('project create reports an API error when the read-back name differs', async () => {
    const transport = transportOf([
      { status: 200, data: { id: 'p9', name: 'Wanted' } },
      { status: 200, data: { id: 'p9', name: 'Other' } },
    ]);
    const result = await run(['project', 'create', '--name', 'Wanted', '--json'], transport);

    expect(result.code).toBe(3);
    expect(JSON.parse(result.stderr).error.code).toBe('API');
    expect(result.stderr).toContain('name');
  });

  it('project create succeeds when the read-back name matches', async () => {
    const transport = transportOf([
      { status: 200, data: { id: 'p9', name: 'Wanted' } },
      { status: 200, data: { id: 'p9', name: 'Wanted' } },
    ]);
    const result = await run(['project', 'create', '--name', 'Wanted', '--json'], transport);

    expect(result.code).toBe(0);
  });
});
