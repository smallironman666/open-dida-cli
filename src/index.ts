#!/usr/bin/env node
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command, CommanderError } from 'commander';
import {
  createCommandContext,
  type CommandContext,
  type CommandRegistrar,
  type GlobalOptions,
} from './cli/context.js';
import { PROGRAM_NAME } from './cli/identity.js';
import { CliExit, EXIT } from './cli/errors.js';
import { printErr, type OutputWriter } from './cli/output.js';
import { registerAuth } from './commands/auth.js';
import { registerProject } from './commands/project.js';
import { registerTask } from './commands/task.js';
import { registerTrash } from './commands/trash.js';
import { registerTag } from './commands/tag.js';
import { registerHabit } from './commands/habit.js';
import { registerFocus } from './commands/focus.js';
import { registerCalendar } from './commands/calendar.js';
import { registerCountdown } from './commands/countdown.js';
import { registerPreference } from './commands/preference.js';
import { registerSmartList } from './commands/smart-list.js';
import { registerClosed } from './commands/closed.js';
import { registerStats } from './commands/stats.js';
import { registerSettings } from './commands/settings.js';
import { registerBatch } from './commands/batch.js';

const requireFromHere = createRequire(import.meta.url);
const { version: VERSION } = requireFromHere('../package.json') as { version: string };

const HELP_HINT = `run \`${PROGRAM_NAME} --help\` for usage`;

/**
 * Command modules mount themselves here through `registerX(program, ctx)`.
 * Registration happens before parsing so the context reflects the parsed
 * global switches when an action eventually runs.
 */
const COMMAND_REGISTRARS: CommandRegistrar[] = [registerAuth, registerProject, registerTask, registerTrash, registerTag, registerHabit, registerFocus, registerCalendar, registerCountdown, registerPreference, registerSmartList, registerClosed, registerStats, registerSettings, registerBatch];

export interface RunCliOptions {
  stdout?: OutputWriter;
  stderr?: OutputWriter;
  /** Command modules to mount; defaults to the built-in registry. */
  registrars?: readonly CommandRegistrar[];
}

export interface ProgramSetup {
  stdout: OutputWriter;
  stderr: OutputWriter;
  registrars?: readonly CommandRegistrar[];
}

export function buildProgram({
  stdout,
  stderr,
  registrars = COMMAND_REGISTRARS,
}: ProgramSetup): { program: Command; ctx: CommandContext } {
  const program = new Command();
  program
    .name(PROGRAM_NAME)
    .description('Agent-friendly command line interface for Dida365 (TickTick)')
    .version(VERSION, '--version', 'print the version number')
    .option('--json', 'write JSON envelopes (the only output format)', false)
    .option('--dry-run', 'show what would change without calling the Dida365 API', false)
    .option('--yes', 'skip interactive confirmation prompts', false)
    .option('--debug', 'write request diagnostics to stderr', false)
    .argument('[command...]', 'command to run')
    .showSuggestionAfterError(false)
    .exitOverride()
    .configureOutput({
      writeOut: (text) => {
        stdout.write(text);
      },
      writeErr: (text) => {
        stderr.write(text);
      },
      // Errors are rendered as JSON envelopes by runCli instead of plain text.
      outputError: () => {},
    });

  const ctx = createCommandContext(
    () => program.opts() as Partial<GlobalOptions>,
    { stdout, stderr },
  );

  for (const register of registrars) {
    register(program, ctx);
  }

  return { program, ctx };
}

export async function runCli(argv: string[], options: RunCliOptions = {}): Promise<number> {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const { program } = buildProgram({ stdout, stderr, registrars: options.registrars });

  try {
    await program.parseAsync(argv, { from: 'user' });
  } catch (error) {
    return failureExitCode(error, program, argv, stderr);
  }

  return successExitCode(program, stderr);
}

function failureExitCode(
  error: unknown,
  program: Command,
  argv: string[],
  stderr: OutputWriter,
): number {
  if (error instanceof CliExit) {
    return error.exitCode;
  }

  if (error instanceof CommanderError) {
    // `--version` and `--help` already wrote their output and count as success.
    if (error.exitCode === 0) {
      return EXIT.OK;
    }
    // A missing command already printed help; adding an envelope would mix
    // prose and JSON on the same stream.
    if (error.code === 'commander.help') {
      return error.exitCode;
    }
    return printErr(
      describeAttempt(program, argv),
      {
        code: 'USAGE',
        message: error.message.replace(/^error:\s*/i, ''),
        hint: HELP_HINT,
      },
      stderr,
    );
  }

  throw error;
}

function successExitCode(program: Command, stderr: OutputWriter): number {
  const operands = program.args;

  if (program.commands.length === 0) {
    if (operands.length > 0) {
      return printErr(
        operands.join(' '),
        {
          code: 'USAGE',
          message: `unknown command: ${operands[0]}`,
          hint: HELP_HINT,
        },
        stderr,
      );
    }
    program.outputHelp();
  }

  return EXIT.OK;
}

function describeAttempt(program: Command, argv: string[]): string {
  // Commander stores unrecognized options in `args` too, so keep only operands.
  const operands = program.args.filter((arg) => !arg.startsWith('-'));
  if (operands.length > 0) {
    return operands.join(' ');
  }
  const positional = argv.filter((arg) => !arg.startsWith('-'));
  return positional.length > 0 ? positional.join(' ') : program.name();
}

/**
 * npm links a global bin to the package file, so `process.argv[1]` is a
 * symlink while `import.meta.url` is the real path. Compare real paths.
 */
function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  try {
    return realpathSync(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`open-dida-cli: ${message}\n`);
      process.exitCode = EXIT.USAGE;
    });
}
