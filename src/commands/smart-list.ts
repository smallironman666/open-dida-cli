import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { buildSmartListSync, buildSmartListWrite, type SmartListOperation } from '../domains/smart-list.js';
import { HttpError } from '../http/types.js';
import { executeOrDryRun, failFrom, webFor, type CommandDeps } from './support.js';

interface SmartListSnapshot {
  filters?: Array<Record<string, unknown>>;
}

function operation(options: Record<string, string | undefined>, deleted = false): SmartListOperation {
  const op: SmartListOperation = {
    id: options.id,
    name: options.name,
    rule: options.rule ?? '{}',
    deleted,
  };
  return op;
}

export function registerSmartList(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const smart = program.command('smart-list').description('manage private smart lists');

  smart
    .command('list')
    .description('list smart lists from the web snapshot')
    .action(async () => {
      const command = 'smart-list list';
      try {
        const web = webFor(ctx, command, deps);
        const snapshot = await web.request<SmartListSnapshot>(buildSmartListSync());
        ctx.printOk(command, snapshot.filters ?? []);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  for (const [name, description, deleted] of [
    ['create', 'create a smart list', false],
    ['update', 'update a smart list', false],
    ['delete', 'delete a smart list', true],
  ] as const) {
    smart
      .command(name)
      .description(description)
      .option('--id <id>', 'smart-list id')
      .option('--name <name>', 'smart-list name')
      .option('--rule <json>', 'rule JSON string')
      .action(async (options: Record<string, string | undefined>) => {
        const command = `smart-list ${name}`;
        try {
          if (name !== 'create' && options.id === undefined) {
            ctx.fail(command, { code: 'USAGE', message: `${name} requires --id` });
          }
          if (name === 'delete' && !ctx.yes) {
            ctx.fail(command, {
              code: 'CONFIRMATION',
              message: 'smart-list delete requires --yes',
              hint: 'add --yes after reviewing the smart list',
            });
          }
          const web = webFor(ctx, command, deps);
          const result = await executeOrDryRun(
            ctx,
            command,
            web,
            buildSmartListWrite(operation(options, deleted)),
          );
          if (!result.dryRun) {
            if (name === 'delete' && options.id !== undefined) {
              const snapshot = await web.request<SmartListSnapshot>(buildSmartListSync());
              const filters = snapshot.filters ?? [];
              if (filters.some((item) => String(item.id) === options.id)) {
                throw new HttpError(
                  'API',
                  `smart-list ${options.id} is still readable after the delete`,
                );
              }
            }
            ctx.printOk(command, { changed: true, operation: name });
          }
        } catch (error) {
          failFrom(ctx, command, error);
        }
      });
  }
}
