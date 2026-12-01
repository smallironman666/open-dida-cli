import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import {
  assertStamp,
  buildHabitCheckin,
  buildHabitCheckins,
  buildHabitCreate,
  buildHabitGet,
  buildHabitList,
  buildHabitSections,
  buildHabitUpdate,
  type HabitWriteInput,
} from '../domains/habit.js';
import { executeOrDryRun, failFrom, openApiFor, type CommandDeps } from './support.js';

function csv(value: string | undefined): string[] | undefined {
  return value?.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
}

function num(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

function bool(value: string | undefined): boolean | undefined {
  return value === undefined ? undefined : value.toLowerCase() === 'true';
}

function habitFields(options: Record<string, string | undefined>): HabitWriteInput {
  return {
    name: options.name,
    iconRes: options.iconRes,
    color: options.color,
    sortOrder: num(options.sortOrder),
    status: num(options.status),
    encouragement: options.encouragement,
    type: options.type,
    goal: num(options.goal),
    step: num(options.step),
    unit: options.unit,
    repeatRule: options.repeat,
    reminders: csv(options.reminders),
    recordEnable: bool(options.recordEnable),
    sectionId: options.sectionId,
    targetDays: num(options.targetDays),
    targetStartDate:
      options.targetStartDate === undefined ? undefined : assertStamp(options.targetStartDate, '--target-start-date'),
    completedCycles: num(options.completedCycles),
    exDates: csv(options.exDates),
    style: num(options.style),
  };
}

function writeOptions(command: ReturnType<Command['command']>): ReturnType<Command['command']> {
  return command
    .option('--icon-res <id>', 'icon resource id')
    .option('--color <hex>', 'color')
    .option('--sort-order <n>', 'sort order')
    .option('--status <n>', 'status')
    .option('--encouragement <text>', 'encouragement text')
    .option('--type <type>', 'habit type')
    .option('--goal <n>', 'goal')
    .option('--step <n>', 'step')
    .option('--unit <unit>', 'unit')
    .option('--repeat <rule>', 'repeat rule')
    .option('--reminders <list>', 'reminders, comma separated')
    .option('--record-enable <bool>', 'true or false')
    .option('--section-id <id>', 'section id')
    .option('--target-days <n>', 'target days')
    .option('--target-start-date <YYYYMMDD>', 'target start date')
    .option('--completed-cycles <n>', 'completed cycles')
    .option('--ex-dates <list>', 'excluded dates, comma separated')
    .option('--style <n>', 'style');
}

export function registerHabit(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const habit = program.command('habit').description('manage habits and check-ins');

  habit
    .command('get')
    .description('read one habit')
    .argument('<habitId>')
    .action(async (habitId: string) => {
      const command = 'habit get';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildHabitGet(habitId)));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  habit
    .command('list')
    .description('list every habit')
    .action(async () => {
      const command = 'habit list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildHabitList()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  const section = habit.command('section').description('habit sections');
  section
    .command('list')
    .description('list habit sections')
    .action(async () => {
      const command = 'habit section list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildHabitSections()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  writeOptions(
    habit
      .command('create')
      .description('create a habit')
      .requiredOption('--name <name>', 'habit name'),
  ).action(async (options: Record<string, string | undefined>) => {
    const command = 'habit create';
    try {
      const client = openApiFor(ctx, command, deps);
      const result = await executeOrDryRun(
        ctx,
        command,
        client,
        buildHabitCreate(habitFields(options)),
      );
      if (!result.dryRun) {
        ctx.printOk(command, result.data);
      }
    } catch (error) {
      failFrom(ctx, command, error);
    }
  });

  writeOptions(
    habit
      .command('update')
      .description('update a habit')
      .argument('<habitId>')
      .option('--name <name>', 'habit name'),
  ).action(async (habitId: string, options: Record<string, string | undefined>) => {
    const command = 'habit update';
    try {
      const client = openApiFor(ctx, command, deps);
      const result = await executeOrDryRun(
        ctx,
        command,
        client,
        buildHabitUpdate(habitId, habitFields(options)),
      );
      if (!result.dryRun) {
        ctx.printOk(command, result.data);
      }
    } catch (error) {
      failFrom(ctx, command, error);
    }
  });

  habit
    .command('checkin')
    .description('create or update a check-in')
    .argument('<habitId>')
    .requiredOption('--stamp <YYYYMMDD>', 'date stamp')
    .option('--time <iso>', 'check-in time')
    .option('--op-time <iso>', 'operation time')
    .option('--value <n>', 'value')
    .option('--goal <n>', 'goal')
    .option('--status <n>', 'status')
    .action(async (habitId: string, options: Record<string, string | undefined>) => {
      const command = 'habit checkin';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildHabitCheckin(habitId, {
            stamp: assertStamp(options.stamp as string),
            time: options.time,
            opTime: options.opTime,
            value: num(options.value),
            goal: num(options.goal),
            status: num(options.status),
          }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  habit
    .command('checkins')
    .description('list check-ins in a date range')
    .requiredOption('--habits <ids>', 'habit ids, comma separated')
    .requiredOption('--from <YYYYMMDD>', 'start stamp')
    .requiredOption('--to <YYYYMMDD>', 'end stamp')
    .action(async (options: { habits: string; from: string; to: string }) => {
      const command = 'habit checkins';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(
          command,
          await client.request(
            buildHabitCheckins(
              options.habits.split(',').map((item) => item.trim()),
              assertStamp(options.from, '--from'),
              assertStamp(options.to, '--to'),
            ),
          ),
        );
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
