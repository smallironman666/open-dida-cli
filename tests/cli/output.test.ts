import { describe, expect, it } from 'vitest';
import { EXIT, exitCodeFor } from '../../src/cli/errors';
import { printErr, printOk, renderJson, type OutputWriter } from '../../src/cli/output';

interface MemoryWriter extends OutputWriter {
  readonly text: string;
}

function memoryWriter(): MemoryWriter {
  const chunks: string[] = [];
  return {
    write(chunk: string): boolean {
      chunks.push(chunk);
      return true;
    },
    get text(): string {
      return chunks.join('');
    },
  };
}

describe('json envelope', () => {
  it('wraps success data', () => {
    expect(JSON.parse(renderJson({ ok: true, command: 'task list', data: [{ id: '1' }], meta: { count: 1 } })))
      .toEqual({ ok: true, command: 'task list', data: [{ id: '1' }], meta: { count: 1 } });
  });
  it('wraps errors with code and hint', () => {
    expect(JSON.parse(renderJson({ ok: false, command: 'tag delete', error: { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' } })))
      .toEqual({ ok: false, command: 'tag delete', error: { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' } });
  });
});

describe('exit codes', () => {
  it('maps every error code to its documented exit status', () => {
    expect(EXIT).toEqual({ OK: 0, USAGE: 1, AUTH: 2, API: 3, NETWORK: 4, CONFIRMATION: 5 });
    expect(exitCodeFor('USAGE')).toBe(1);
    expect(exitCodeFor('AUTH')).toBe(2);
    expect(exitCodeFor('API')).toBe(3);
    expect(exitCodeFor('NETWORK')).toBe(4);
    expect(exitCodeFor('CONFIRMATION')).toBe(5);
  });
});

describe('print helpers', () => {
  it('printOk writes one success envelope line to the injected writer', () => {
    const writer = memoryWriter();
    printOk('task list', [{ id: '1' }], { count: 1 }, writer);
    expect(writer.text.endsWith('\n')).toBe(true);
    expect(writer.text.trimEnd().includes('\n')).toBe(false);
    expect(JSON.parse(writer.text)).toEqual({
      ok: true,
      command: 'task list',
      data: [{ id: '1' }],
      meta: { count: 1 },
    });
  });

  it('printOk omits data and meta when not provided', () => {
    const writer = memoryWriter();
    printOk('auth status', undefined, undefined, writer);
    expect(JSON.parse(writer.text)).toEqual({ ok: true, command: 'auth status' });
  });

  it('printErr writes one error envelope and returns the matching exit code', () => {
    const writer = memoryWriter();
    const code = printErr('tag delete', { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' }, writer);
    expect(code).toBe(EXIT.CONFIRMATION);
    expect(JSON.parse(writer.text)).toEqual({
      ok: false,
      command: 'tag delete',
      error: { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' },
    });
  });

  it('printErr omits hint when absent', () => {
    const writer = memoryWriter();
    printErr('task get', { code: 'API', message: 'upstream 500' }, writer);
    expect(JSON.parse(writer.text)).toEqual({
      ok: false,
      command: 'task get',
      error: { code: 'API', message: 'upstream 500' },
    });
  });
});
