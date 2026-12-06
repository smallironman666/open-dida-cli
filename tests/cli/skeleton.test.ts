import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/index';
import type { CommandRegistrar } from '../../src/cli/context';

interface Captured {
  stdout: string;
  stderr: string;
}

async function run(
  args: string[],
  registrars?: CommandRegistrar[],
): Promise<{ code: number; io: Captured }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(args, {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    registrars,
  });
  return { code, io: { stdout: out.join(''), stderr: err.join('') } };
}

describe('cli skeleton', () => {
  it('prints the package version and exits 0', async () => {
    const { code, io } = await run(['--version']);
    expect(code).toBe(0);
    expect(io.stdout.trim()).toBe('0.1.0');
    expect(io.stderr).toBe('');
  });

  it('shows help when no command is given', async () => {
    const { code, io } = await run([]);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    expect(io.stderr).toContain('Usage: opendida');
    expect(io.stderr).not.toContain('"ok":false');
  });

  it('uses the short entry name in help output', async () => {
    const { code, io } = await run(['--help']);
    expect(code).toBe(0);
    expect(io.stdout).toContain('Usage: opendida');
    expect(io.stdout).not.toContain('open-dida-cli');
  });

  it('points users at the short entry name in the usage hint', async () => {
    const { io } = await run(['bogus']);
    expect(JSON.parse(io.stderr).error.hint).toContain('opendida --help');
    expect(JSON.parse(io.stderr).error.hint).not.toContain('open-dida-cli');
  });

  it('rejects an unknown command with a USAGE envelope and exit 1', async () => {
    const { code, io } = await run(['bogus']);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    const envelope = JSON.parse(io.stderr);
    expect(envelope).toEqual({
      ok: false,
      command: 'bogus',
      error: { code: 'USAGE', message: "unknown command 'bogus'", hint: expect.any(String) },
    });
  });

  it('rejects an unknown global option with a USAGE envelope and exit 1', async () => {
    const { code, io } = await run(['--nope']);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    const envelope = JSON.parse(io.stderr);
    expect(envelope.ok).toBe(false);
    expect(envelope.error.code).toBe('USAGE');
    expect(envelope.error.message).toContain('unknown option');
  });

  it('parses the global options without failing', async () => {
    const { code, io } = await run(['--json', '--dry-run', '--yes', '--debug', '--version']);
    expect(code).toBe(0);
    expect(io.stdout.trim()).toBe('0.1.0');
  });
});

describe('command mounting convention', () => {
  const registerPing: CommandRegistrar = (program, ctx) => {
    program.command('ping').action(() => {
      ctx.printOk('ping', { pong: true });
    });
  };

  it('shows help without an error envelope when subcommands exist and none is given', async () => {
    const { code, io } = await run([], [registerPing]);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    expect(io.stderr).toContain('Usage: opendida');
    expect(io.stderr).not.toContain('"ok":false');
  });

  it('rejects an unknown command when subcommands are registered', async () => {
    const { code, io } = await run(['nope'], [registerPing]);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    expect(JSON.parse(io.stderr)).toMatchObject({
      ok: false,
      command: 'nope',
      error: { code: 'USAGE', message: "unknown command 'nope'" },
    });
  });

  it('runs a command mounted by registerX(program, ctx)', async () => {
    const { code, io } = await run(['ping'], [registerPing]);
    expect(code).toBe(0);
    expect(JSON.parse(io.stdout)).toEqual({ ok: true, command: 'ping', data: { pong: true } });
    expect(io.stderr).toBe('');
  });

  it('gives mounted commands the parsed global switches wherever they appear', async () => {
    const registerFlags: CommandRegistrar = (program, ctx) => {
      program.command('flags').action(() => {
        ctx.printOk('flags', {
          json: ctx.json,
          dryRun: ctx.dryRun,
          yes: ctx.yes,
          debug: ctx.debug,
        });
      });
    };

    const { code, io } = await run(['flags', '--json', '--dry-run', '--yes', '--debug'], [
      registerFlags,
    ]);
    expect(code).toBe(0);
    expect(JSON.parse(io.stdout).data).toEqual({
      json: true,
      dryRun: true,
      yes: true,
      debug: true,
    });
  });

  it('exits with the status matching an error reported through ctx.fail', async () => {
    const registerBoom: CommandRegistrar = (program, ctx) => {
      program.command('boom').action(() => {
        ctx.fail('boom', { code: 'AUTH', message: 'no token stored' });
      });
    };

    const { code, io } = await run(['boom'], [registerBoom]);
    expect(code).toBe(2);
    expect(io.stdout).toBe('');
    expect(JSON.parse(io.stderr)).toEqual({
      ok: false,
      command: 'boom',
      error: { code: 'AUTH', message: 'no token stored' },
    });
  });
});

describe('package metadata', () => {
  const pkg = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  ) as {
    bin?: Record<string, string>;
    dependencies?: Record<string, string>;
    engines?: Record<string, string>;
  };
  const lock = JSON.parse(
    readFileSync(new URL('../../package-lock.json', import.meta.url), 'utf8'),
  ) as { packages?: Record<string, { version?: string; engines?: Record<string, string> }> };

  it('exposes opendida as the primary entry point with two aliases', () => {
    expect(pkg.bin).toEqual({
      opendida: './dist/index.js',
      odida: './dist/index.js',
      'open-dida': './dist/index.js',
    });
  });

  it('keeps commander on a major that supports Node 20', () => {
    expect(pkg.engines?.node).toBe('>=20');
    expect(pkg.dependencies?.commander).toMatch(/^\^13\./);

    const locked = lock.packages?.['node_modules/commander'];
    expect(locked?.version).toMatch(/^13\./);
    expect(locked?.engines?.node).toBe('>=18');
  });
});
