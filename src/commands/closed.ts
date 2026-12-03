import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildClosedList } from '../domains/closed.js';
import { failFrom, webFor, type CommandDeps } from './support.js';

export function registerClosed(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const closed = program.command('closed').description('read completed task history for projects');
  closed
    .command('list')
    .description('list completed task history in a date range')
    .requiredOption('--projects <ids>', 'project ids, comma separated')
    .requiredOption('--from <datetime>', 'range start, full date-time')
    .requiredOption('--to <datetime>', 'range end, full date-time')
    .action(async (options: { projects: string; from: string; to: string }) => {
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
            ),
          ),
        );
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
