import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildStatsGeneral } from '../domains/stats.js';
import { failFrom, webFor, type CommandDeps } from './support.js';

export function registerStats(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const stats = program.command('stats').description('read private statistics');
  stats
    .command('general')
    .description('get general statistics')
    .action(async () => {
      const command = 'stats general';
      try {
        const web = webFor(ctx, command, deps);
        ctx.printOk(command, await web.request(buildStatsGeneral()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
