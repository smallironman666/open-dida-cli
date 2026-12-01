import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildTrashList } from '../domains/trash.js';
import { failFrom, webFor, type CommandDeps } from './support.js';

export function registerTrash(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const trash = program.command('trash').description('read the web trash listing');

  trash
    .command('list')
    .description('list trashed objects from the web channel')
    .option('--from <cursor>', 'pagination cursor')
    .action(async (options: { from?: string }) => {
      const command = 'trash list';
      try {
        const client = webFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildTrashList(options.from)));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
