import { exitCodeFor, type ErrorCode, type ExitCode } from './errors.js';

/**
 * Minimal writable sink. Commands receive the real process streams in
 * production and in-memory buffers in tests.
 */
export interface OutputWriter {
  write(chunk: string): unknown;
}

export interface CliErrorPayload {
  code: ErrorCode;
  message: string;
  hint?: string;
}

export interface SuccessEnvelope<T = unknown> {
  ok: true;
  command: string;
  data?: T;
  meta?: Record<string, unknown>;
}

export interface ErrorEnvelope {
  ok: false;
  command: string;
  error: CliErrorPayload;
}

export type CliEnvelope<T = unknown> = SuccessEnvelope<T> | ErrorEnvelope;

export function renderJson(value: unknown): string {
  return JSON.stringify(value);
}

/**
 * Writes the success envelope as a single JSON line. `data` and `meta` are
 * omitted from the output when they are undefined.
 */
export function printOk<T>(
  command: string,
  data?: T,
  meta?: Record<string, unknown>,
  writer: OutputWriter = process.stdout,
): void {
  writer.write(`${renderJson({ ok: true, command, data, meta })}\n`);
}

/**
 * Writes the error envelope as a single JSON line and returns the exit status
 * that matches the error code.
 */
export function printErr(
  command: string,
  error: CliErrorPayload,
  writer: OutputWriter = process.stderr,
): ExitCode {
  writer.write(`${renderJson({ ok: false, command, error })}\n`);
  return exitCodeFor(error.code);
}
