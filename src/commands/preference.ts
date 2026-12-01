import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildPreferenceGet } from '../domains/preference.js';
import { failFrom, openApiFor, type CommandDeps } from './support.js';

export function registerPreference(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const preference = program.command('preference').description('read user preferences');
  preference
    .command('get')
    .description('get user preferences')
    .action(async () => {
      const command = 'preference get';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildPreferenceGet()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
