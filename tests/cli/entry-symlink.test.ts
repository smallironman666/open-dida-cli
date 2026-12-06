import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const built = resolve('dist/index.js');

/**
 * npm links a global bin to the package entry, so the process is started
 * through a symlink. This runs the built entry the same way.
 */
describe.skipIf(!existsSync(built))('built entry point', () => {
  it('prints the version when started through a symlink', () => {
    const dir = mkdtempSync(join(tmpdir(), 'odida-bin-'));
    const link = join(dir, 'odida');
    symlinkSync(built, link);

    const out = execFileSync(process.execPath, [link, '--version'], { encoding: 'utf8' });

    expect(out.trim()).toBe('0.1.0');
  });

  it('prints usage when started through a symlink', () => {
    const dir = mkdtempSync(join(tmpdir(), 'odida-bin-'));
    const link = join(dir, 'odida');
    symlinkSync(built, link);

    const out = execFileSync(process.execPath, [link, '--help'], { encoding: 'utf8' });

    expect(out).toContain('Usage: opendida');
  });
});
