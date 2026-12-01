import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildSettingsGet } from '../domains/settings.js';
import { failFrom, webFor, type CommandDeps } from './support.js';

export function registerSettings(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const settings = program.command('settings').description('read private settings');
  settings
    .command('get')
    .description('get settings; read-only')
    .action(async () => {
      const command = 'settings get';
      try {
        const web = webFor(ctx, command, deps);
        ctx.printOk(command, await web.request(buildSettingsGet()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
