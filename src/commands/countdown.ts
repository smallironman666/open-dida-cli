import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildCountdownList } from '../domains/countdown.js';
import { failFrom, openApiFor, type CommandDeps } from './support.js';

export function registerCountdown(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const countdown = program.command('countdown').description('list countdowns');
  countdown
    .command('list')
    .description('list every countdown')
    .action(async () => {
      const command = 'countdown list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildCountdownList()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
