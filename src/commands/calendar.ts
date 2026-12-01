import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildCalendarAccountList, buildCalendarEventQuery } from '../domains/calendar.js';
import { failFrom, openApiFor, type CommandDeps } from './support.js';

export function registerCalendar(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const calendar = program.command('calendar').description('read connected calendars');
  const account = calendar.command('account').description('calendar accounts');
  account
    .command('list')
    .description('list connected calendar accounts')
    .action(async () => {
      const command = 'calendar account list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildCalendarAccountList()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  const event = calendar.command('event').description('calendar events');
  event
    .command('query')
    .description('query events over at most three months')
    .option('--account <id>', 'account id')
    .option('--begin <date>', 'range start')
    .option('--end <date>', 'range end')
    .action(async (options: { account?: string; begin?: string; end?: string }) => {
      const command = 'calendar event query';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(
          command,
          await client.request(
            buildCalendarEventQuery({
              accountId: options.account,
              begin: options.begin,
              end: options.end,
            }),
          ),
        );
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
