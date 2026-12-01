import { homedir } from 'node:os';
import { join } from 'node:path';

const APP_DIR_NAME = 'open-dida-cli';

/**
 * Directory that holds every persisted file the CLI owns.
 *
 * Resolved on each call rather than cached, so tests (and users with a
 * redirected HOME) can retarget it without reloading the module.
 */
export function configDir(): string {
  const home = process.env.HOME || homedir();
  return join(home, '.config', APP_DIR_NAME);
}
