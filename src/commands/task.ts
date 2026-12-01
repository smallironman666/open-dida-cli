import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import {
  assertValidDate,
  buildProjectTasks,
  buildTaskCompleted,
  buildTaskFilter,
  buildTaskGet,
  buildTaskSearch,
  listAllTasks,
  pickTaskFields,
  type Task,
  type TaskFilter,
  type TaskSearchInput,
} from '../domains/task.js';
import { failFrom, openApiFor, type CommandDeps } from './support.js';

function splitCsv(value: string | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parts = value.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  return parts.length > 0 ? parts : undefined;
}

function splitNumbers(value: string | undefined): number[] | undefined {
  return splitCsv(value)?.map((part) => Number(part));
}

function tasksFromData(payload: unknown): Task[] {
  if (typeof payload !== 'object' || payload === null || !Array.isArray((payload as { tasks?: unknown }).tasks)) {
    return [];
  }
  return (payload as { tasks: Task[] }).tasks;
}

export function registerTask(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const task = program.command('task').description('read and write tasks');

  task
    .command('get')
    .description('read one task')
    .argument('<projectId>')
    .argument('<taskId>')
    .action(async (projectId: string, taskId: string) => {
      const command = 'task get';
      try {
        const client = openApiFor(ctx, command, deps);
        const payload = await client.request<Task>(buildTaskGet(projectId, taskId));
        ctx.printOk(command, pickTaskFields(payload));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('list')
    .description('list tasks across every project and the Inbox')
    .option('--project <projectId>', 'restrict to one project')
    .action(async (options: { project?: string }) => {
      const command = 'task list';
      try {
        const client = openApiFor(ctx, command, deps);
        const tasks =
          options.project === undefined
            ? await listAllTasks(client, { envInboxId: deps.inboxId })
            : tasksFromData(await client.request(buildProjectTasks(options.project)));
        ctx.printOk(command, tasks, { count: tasks.length });
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('search')
    .description('search tasks by keyword and conditions')
    .argument('[keywords]')
    .option('--projects <ids>', 'project ids, comma separated')
    .option('--tags <tags>', 'tags, comma separated')
    .option('--status <codes>', 'status codes, comma separated')
    .option('--start-date <date>', 'due date lower bound')
    .option('--end-date <date>', 'due date upper bound')
    .action(async (keywords: string | undefined, options: Record<string, string | undefined>) => {
      const command = 'task search';
      try {
        assertValidDate(options.startDate, '--start-date');
        assertValidDate(options.endDate, '--end-date');
        const client = openApiFor(ctx, command, deps);
        const input: TaskSearchInput = {
          keywords,
          projectIds: splitCsv(options.projects),
          tags: splitCsv(options.tags),
          status: splitNumbers(options.status),
          startDate: options.startDate,
          endDate: options.endDate,
        };
        const data = await client.request(buildTaskSearch(input));
        ctx.printOk(command, data);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('filter')
    .description('filter tasks by advanced conditions')
    .option('--projects <ids>', 'project ids, comma separated')
    .option('--priority <levels>', 'priority levels, comma separated')
    .option('--tag <tags>', 'tags, comma separated')
    .option('--kind <kinds>', 'task kinds, comma separated')
    .option('--status <codes>', 'status codes, comma separated')
    .option('--start-date <date>', 'due date lower bound')
    .option('--end-date <date>', 'due date upper bound')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'task filter';
      try {
        assertValidDate(options.startDate, '--start-date');
        assertValidDate(options.endDate, '--end-date');
        const client = openApiFor(ctx, command, deps);
        const filter: TaskFilter = {
          projectIds: splitCsv(options.projects),
          priority: splitNumbers(options.priority),
          tag: splitCsv(options.tag),
          kind: splitCsv(options.kind),
          status: splitNumbers(options.status),
          startDate: options.startDate,
          endDate: options.endDate,
        };
        const data = await client.request(buildTaskFilter(filter));
        ctx.printOk(command, data);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('completed')
    .description('list completed tasks')
    .option('--projects <ids>', 'project ids, comma separated')
    .option('--start-date <date>', 'start of the completion range')
    .option('--end-date <date>', 'end of the completion range')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'task completed';
      try {
        assertValidDate(options.startDate, '--start-date');
        assertValidDate(options.endDate, '--end-date');
        const client = openApiFor(ctx, command, deps);
        const data = await client.request(
          buildTaskCompleted({
            from: options.startDate,
            to: options.endDate,
            projectIds: splitCsv(options.projects),
          }),
        );
        ctx.printOk(command, data);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
