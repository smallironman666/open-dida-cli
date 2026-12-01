import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildClosedList } from '../domains/closed.js';
import { failFrom, webFor, type CommandDeps } from './support.js';

export function registerClosed(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const closed = program.command('closed').description('read closed task history');
  closed
    .command('list')
    .description('list abandoned task history for projects')
    .requiredOption('--projects <ids>', 'project ids, comma separated')
    .requiredOption('--from <datetime>', 'range start, full date-time')
    .requiredOption('--to <datetime>', 'range end, full date-time')
    .option('--status <status>', 'status filter', '-1')
    .action(async (options: { projects: string; from: string; to: string; status: string }) => {
      const command = 'closed list';
      try {
        const web = webFor(ctx, command, deps);
        ctx.printOk(
          command,
          await web.request(
            buildClosedList(
              options.projects.split(',').map((item) => item.trim()),
              options.from,
              options.to,
              options.status,
            ),
          ),
        );
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
