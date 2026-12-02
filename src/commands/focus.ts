import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { HttpError } from '../http/types.js';
import {
  buildFocusCreate,
  buildFocusDelete,
  buildFocusGet,
  buildFocusList,
  buildFocusUpdate,
  parseFocusType,
  type FocusWriteInput,
} from '../domains/focus.js';
import { executeOrDryRun, failFrom, openApiFor, type CommandDeps } from './support.js';


function parseTasks(value: string | undefined): unknown[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(value) as unknown[];
  } catch {
    // The parser message quotes the raw value; keep it out of stderr.
    throw new HttpError('USAGE', '--tasks must be a JSON array');
  }
}

function num(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

function focusFields(options: Record<string, string | undefined>): Omit<FocusWriteInput, 'type'> {
  return {
    taskId: options.taskId,
    note: options.note,
    tasks: parseTasks(options.tasks),
    status: num(options.status),
    startTime: options.startTime,
    endTime: options.endTime,
    pauseDuration: num(options.pauseDuration),
    adjustTime: num(options.adjustTime),
    added: options.added === undefined ? undefined : options.added.toLowerCase() === 'true',
    duration: num(options.duration),
    relationType: options.relationType?.split(',').map((item) => Number(item)),
  };
}

export function registerFocus(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const focus = program.command('focus').description('manage focus records');

  focus
    .command('get')
    .description('read one focus record')
    .argument('<focusId>')
    .requiredOption('--type <type>', '0|pomodoro or 1|timing')
    .action(async (focusId: string, options: { type: string }) => {
      const command = 'focus get';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildFocusGet(focusId, parseFocusType(options.type))));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  focus
    .command('list')
    .description('list focus records in a range of at most 30 days')
    .requiredOption('--from <iso>', 'range start')
    .requiredOption('--to <iso>', 'range end')
    .requiredOption('--type <type>', '0|pomodoro or 1|timing')
    .action(async (options: { from: string; to: string; type: string }) => {
      const command = 'focus list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(
          command,
          await client.request(buildFocusList(options.from, options.to, parseFocusType(options.type))),
        );
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  focus
    .command('create')
    .description('create a focus record')
    .requiredOption('--type <type>', '0|pomodoro or 1|timing')
    .requiredOption('--start-time <iso>', 'start time')
    .requiredOption('--end-time <iso>', 'end time')
    .option('--task-id <taskId>', 'task id')
    .option('--note <note>', 'note')
    .option('--tasks <json>', 'task briefs JSON')
    .option('--pause-duration <seconds>', 'pause duration')
    .option('--adjust-time <seconds>', 'adjusted time')
    .option('--added <bool>', 'true or false')
    .option('--status <n>', 'pomodoro status')
    .option('--duration <seconds>', 'duration')
    .option('--relation-type <types>', 'relation types, comma separated')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'focus create';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildFocusCreate({
            ...focusFields(options),
            type: parseFocusType(options.type as string),
            startTime: options.startTime as string,
            endTime: options.endTime as string,
          }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  focus
    .command('update')
    .description('update a focus record')
    .argument('<focusId>')
    .requiredOption('--type <type>', '0|pomodoro or 1|timing')
    .option('--task-id <taskId>', 'task id')
    .option('--note <note>', 'note')
    .option('--tasks <json>', 'task briefs JSON')
    .option('--status <n>', 'pomodoro status')
    .option('--start-time <iso>', 'start time')
    .option('--end-time <iso>', 'end time')
    .option('--pause-duration <seconds>', 'pause duration')
    .option('--adjust-time <seconds>', 'adjusted time')
    .option('--added <bool>', 'true or false')
    .action(async (focusId: string, options: Record<string, string | undefined>) => {
      const command = 'focus update';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildFocusUpdate(focusId, {
            ...focusFields(options),
            type: parseFocusType(options.type as string),
          }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  focus
    .command('delete')
    .description('delete a focus record')
    .argument('<focusId>')
    .requiredOption('--type <type>', '0|pomodoro or 1|timing')
    .action(async (focusId: string, options: { type: string }) => {
      const command = 'focus delete';
      try {
        if (!ctx.yes) {
          ctx.fail(command, { code: 'CONFIRMATION', message: 'focus delete requires --yes' });
        }
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildFocusDelete(focusId, parseFocusType(options.type)),
        );
        if (!result.dryRun) {
          ctx.printOk(command, { deleted: true, focusId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
