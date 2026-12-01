/**
 * Error taxonomy and process exit codes shared by every command.
 *
 * The five error codes are part of the public contract: agents and scripts
 * branch on them, so new codes must not be introduced without a design change.
 */
export type ErrorCode = 'USAGE' | 'AUTH' | 'API' | 'NETWORK' | 'CONFIRMATION';

/**
 * Process exit status for each outcome. Every error code has exactly one
 * dedicated status so callers can tell the failure class from `$?` alone.
 */
export const EXIT = {
  OK: 0,
  USAGE: 1,
  AUTH: 2,
  API: 3,
  NETWORK: 4,
  CONFIRMATION: 5,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export function exitCodeFor(code: ErrorCode): ExitCode {
  return EXIT[code];
}

/**
 * Unwinds the CLI after a command has already written its error envelope.
 * Carries the exit status so `runCli` can report it to the caller.
 */
export class CliExit extends Error {
  constructor(readonly exitCode: ExitCode) {
    super(`command exited with status ${exitCode}`);
    this.name = 'CliExit';
  }
}
