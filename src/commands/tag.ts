import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import {
  buildTagCreate,
  buildTagDelete,
  buildTagList,
  buildTagMerge,
  buildTagRename,
  buildTagUpdate,
  tagDeleteWarning,
  type TagCreateInput,
  type TagUpdateInput,
} from '../domains/tag.js';
import { executeOrDryRun, failFrom, openApiFor, webFor, type CommandDeps } from './support.js';

function numberOption(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

export function registerTag(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const tag = program.command('tag').description('list and manage tags');

  tag
    .command('list')
    .description('list all tags')
    .action(async () => {
      const command = 'tag list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildTagList()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  tag
    .command('create')
    .description('create a tag')
    .requiredOption('--name <name>', 'tag name')
    .requiredOption('--label <label>', 'display label; lowercased it must equal name')
    .option('--color <color>', 'tag color')
    .option('--sort-order <n>', 'sort order')
    .option('--sort-type <type>', 'sort type')
    .option('--parent <name>', 'parent tag name')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'tag create';
      try {
        const client = openApiFor(ctx, command, deps);
        const input: TagCreateInput = {
          name: options.name as string,
          label: options.label as string,
          color: options.color,
          sortOrder: numberOption(options.sortOrder),
          sortType: options.sortType,
          parent: options.parent,
        };
        const result = await executeOrDryRun(ctx, command, client, buildTagCreate(input));
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  tag
    .command('update')
    .description('update tag attributes')
    .requiredOption('--name <name>', 'tag name')
    .option('--color <color>', 'tag color')
    .option('--sort-order <n>', 'sort order')
    .option('--sort-type <type>', 'sort type')
    .option('--parent <name>', 'parent tag name')
    .option('--type <n>', 'tag type: 1 personal, 2 shared')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'tag update';
      try {
        const client = openApiFor(ctx, command, deps);
        const input: TagUpdateInput = {
          name: options.name as string,
          color: options.color,
          sortOrder: numberOption(options.sortOrder),
          sortType: options.sortType,
          parent: options.parent,
          type: numberOption(options.type),
        };
        const result = await executeOrDryRun(ctx, command, client, buildTagUpdate(input));
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  tag
    .command('rename')
    .description('rename a tag and update associated tasks')
    .requiredOption('--name <name>', 'current tag name')
    .requiredOption('--new-name <name>', 'new tag name')
    .option('--scope <n>', 'scope 0 or 1', '0')
    .action(async (options: { name: string; newName: string; scope: string }) => {
      const command = 'tag rename';
      try {
        const client = openApiFor(ctx, command, deps);
        const scope = Number(options.scope);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTagRename(options.name, options.newName, scope),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  tag
    .command('delete')
    .description('delete a tag; scope controls how far the deletion reaches')
    .requiredOption('--name <name>', 'tag name')
    .option('--scope <n>', 'scope 0 deletes the tag, scope 1 only clears task links', '0')
    .action(async (options: { name: string; scope: string }) => {
      const command = 'tag delete';
      try {
        const scope = Number(options.scope);
        if (scope !== 0 && scope !== 1) {
          ctx.fail(command, { code: 'USAGE', message: 'scope must be 0 or 1' });
        }
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: `missing --yes: ${tagDeleteWarning(options.name, scope)}`,
            hint: 'add --yes after reviewing the scope warning',
          });
        }
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTagDelete(options.name, scope),
        );
        if (!result.dryRun) {
          ctx.printOk(command, { deleted: true, name: options.name, scope });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  tag
    .command('merge')
    .description('merge one tag into another through the web channel')
    .requiredOption('--from <name>', 'source tag name')
    .requiredOption('--to <name>', 'target tag name')
    .action(async (options: { from: string; to: string }) => {
      const command = 'tag merge';
      try {
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message:
              'missing --yes: merging removes the source tag from every task that carries it',
            hint: 'add --yes after reviewing the merge',
          });
        }
        const client = webFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTagMerge(options.from, options.to),
        );
        if (result.dryRun) {
          return;
        }
        const tags = (await client.request<Array<{ name?: string }>>(buildTagList())) ?? [];
        const sourcePresent = tags.some(
          (item) => item.name?.toLowerCase() === options.from.toLowerCase(),
        );
        ctx.printOk(command, { merged: true, from: options.from, to: options.to, sourcePresent });
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
