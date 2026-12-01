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

  it('shows help and exits 0 when no command is given', async () => {
    const { code, io } = await run([]);
    expect(code).toBe(0);
    expect(io.stdout).toContain('Usage: open-dida-cli');
    expect(io.stderr).toBe('');
  });

  it('rejects an unknown command with a USAGE envelope and exit 1', async () => {
    const { code, io } = await run(['bogus']);
    expect(code).toBe(1);
    expect(io.stdout).toBe('');
    const envelope = JSON.parse(io.stderr);
    expect(envelope).toEqual({
      ok: false,
      command: 'bogus',
      error: { code: 'USAGE', message: 'unknown command: bogus', hint: expect.any(String) },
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
    expect(io.stderr).toContain('Usage: open-dida-cli');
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
