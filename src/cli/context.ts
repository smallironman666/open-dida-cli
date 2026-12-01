import type { Command } from 'commander';
import { CliExit, exitCodeFor, type ExitCode } from './errors.js';
import {
  printErr as writeErr,
  printOk as writeOk,
  type CliErrorPayload,
  type OutputWriter,
} from './output.js';

/**
 * Global switches accepted by every command. They are parsed once on the root
 * program and read lazily through `CommandContext`, so commands registered
 * before parsing still see the final values.
 */
export interface GlobalOptions {
  json: boolean;
  dryRun: boolean;
  yes: boolean;
  debug: boolean;
}

/**
 * Everything a command needs at runtime: the resolved global switches and
 * output sinks that tests can replace. The switches are read lazily, so read
 * `ctx.json` (and friends) inside an action handler rather than capturing them
 * while the command is being registered.
 */
export interface CommandContext extends GlobalOptions {
  stdout: OutputWriter;
  stderr: OutputWriter;
  printOk<T>(command: string, data?: T, meta?: Record<string, unknown>): void;
  printErr(command: string, error: CliErrorPayload): ExitCode;
  /** Writes the error envelope and unwinds the CLI with the matching exit status. */
  fail(command: string, error: CliErrorPayload): never;
}

/**
 * Mounting convention for command modules: `registerX(program, ctx)`.
 */
export type CommandRegistrar = (program: Command, ctx: CommandContext) => void;

export interface CommandStreams {
  stdout: OutputWriter;
  stderr: OutputWriter;
}

export function createCommandContext(
  readOptions: () => Partial<GlobalOptions>,
  streams: CommandStreams,
): CommandContext {
  const { stdout, stderr } = streams;

  return {
    get json(): boolean {
      return readOptions().json === true;
    },
    get dryRun(): boolean {
      return readOptions().dryRun === true;
    },
    get yes(): boolean {
      return readOptions().yes === true;
    },
    get debug(): boolean {
      return readOptions().debug === true;
    },
    stdout,
    stderr,
    printOk<T>(command: string, data?: T, meta?: Record<string, unknown>): void {
      writeOk(command, data, meta, stdout);
    },
    printErr(command: string, error: CliErrorPayload): ExitCode {
      return writeErr(command, error, stderr);
    },
    fail(command: string, error: CliErrorPayload): never {
      writeErr(command, error, stderr);
      throw new CliExit(exitCodeFor(error.code));
    },
  };
}
