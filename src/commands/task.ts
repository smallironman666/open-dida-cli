import type { Command } from 'commander';
import { PROGRAM_NAME } from '../cli/identity.js';
import type { CommandContext } from '../cli/context.js';
import {
  assertValidDate,
  buildProjectTasks,
  buildTaskAbandon,
  buildTaskAssign,
  buildTaskComplete,
  buildTaskCompleteBatch,
  buildTaskCompleted,
  buildTaskCreate,
  buildTaskDelete,
  buildTaskFilter,
  buildTaskGet,
  buildTaskMove,
  buildTaskSearch,
  buildTaskUnassign,
  buildTaskUpdate,
  listAllTasks,
  pickTaskFields,
  type Task,
  type TaskCreateInput,
  type TaskDeleteResult,
  type TaskFilter,
  type TaskSearchInput,
  type TaskUpdateInput,
} from '../domains/task.js';
import { assertProjectExists, verifyTaskFields } from '../http/verify.js';
import { HttpError } from '../http/types.js';
import { executeOrDryRun, failFrom, openApiFor, type CommandDeps } from './support.js';
import { registerComment } from './comment.js';

function splitCsv(value: string | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parts = value.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  return parts.length > 0 ? parts : undefined;
}

const COMPLETE_BATCH_LIMIT = 50;

function splitNumbers(value: string | undefined): number[] | undefined {
  return splitCsv(value)?.map((part) => Number(part));
}

function parseDateOption(value: string | undefined, field: string): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (['null', 'none', ''].includes(value.toLowerCase())) {
    return null;
  }
  assertValidDate(value, field);
  return value;
}

function parseItems(value: string | undefined): unknown[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as unknown[];
    } catch {
      // The parser message quotes the raw value; keep it out of stderr.
      throw new HttpError('USAGE', '--items must be a JSON array or a comma-separated list');
    }
  }
  return trimmed.split(',').map((title) => title.trim()).filter((title) => title.length > 0).map((title) => ({ title }));
}


/**
 * An all-day date is stored as the Beijing midnight that starts it, which is
 * 16:00 UTC on the previous calendar day. Only a bare `YYYY-MM-DD` is
 * converted; an explicit timestamp is sent as given.
 */
function toAllDayUtc(value: string | null | undefined): string | null | undefined {
  if (typeof value !== 'string') {
    return value;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) {
    return value;
  }
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), -8, 0, 0),
  );
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}T${pad(utc.getUTCHours())}:${pad(utc.getUTCMinutes())}:${pad(utc.getUTCSeconds())}+0000`;
}

function optionalNumber(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

function taskWriteFields(options: Record<string, unknown>): Partial<TaskCreateInput> & {
  status?: number;
  completedTime?: string;
  columnId?: string;
  columnName?: string;
} {
  const allDay = options.allDay as boolean | undefined;
  const startDate = parseDateOption(options.startDate as string | undefined, '--start-date');
  const dueDate = parseDateOption(options.dueDate as string | undefined, '--due-date');
  return {
    title: options.title as string | undefined,
    parentId: options.parentId as string | undefined,
    content: options.content as string | undefined,
    desc: options.desc as string | undefined,
    isAllDay: allDay,
    startDate: allDay === true ? toAllDayUtc(startDate) : startDate,
    dueDate: allDay === true ? toAllDayUtc(dueDate) : dueDate,
    timeZone: options.timeZone as string | undefined,
    reminders: splitCsv(options.reminders as string | undefined),
    repeatFlag: options.repeat as string | undefined,
    repeatFrom: options.repeatFrom as string | undefined,
    priority: optionalNumber(options.priority as string | undefined),
    sortOrder: optionalNumber(options.sortOrder as string | undefined),
    items: parseItems(options.items as string | undefined),
    tags: splitCsv(options.tags as string | undefined),
    status: optionalNumber(options.status as string | undefined),
    completedTime: parseDateOption(options.completedTime as string | undefined, '--completed-time') ?? undefined,
    columnId: options.columnId as string | undefined,
    columnName: options.columnName as string | undefined,
  };
}

function definedOnly<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;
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
  registerComment(task, ctx, deps);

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

  task
    .command('create')
    .description('create a task')
    .requiredOption('--title <title>', 'task title')
    .requiredOption('--project <projectId>', 'project id')
    .option('--parent-id <parentId>', 'parent task id')
    .option('--content <content>', 'task content')
    .option('--desc <desc>', 'task description')
    .option('--all-day', 'all-day task')
    .option('--start-date <date>', 'start date')
    .option('--due-date <date>', 'due date')
    .option('--time-zone <tz>', 'time zone')
    .option('--reminders <triggers>', 'reminder triggers, comma separated')
    .option('--repeat <rule>', 'repeat rule (RRULE)')
    .option('--repeat-from <mode>', 'repeat mode 0|1|2')
    .option('--priority <n>', 'priority 0|1|3|5')
    .option('--sort-order <n>', 'sort order')
    .option('--items <json|csv>', 'checklist items')
    .option('--tags <tags>', 'tags, comma separated')
    .action(async (options: Record<string, unknown>) => {
      const command = 'task create';
      try {
        const client = openApiFor(ctx, command, deps);
        const input: TaskCreateInput = {
          ...(definedOnly(taskWriteFields(options)) as Partial<TaskCreateInput>),
          title: options.title as string,
          projectId: options.project as string,
        };
        const spec = buildTaskCreate(input);
        if (!ctx.dryRun) {
          await assertProjectExists(client, input.projectId, { envInboxId: deps.inboxId });
        }
        const result = await executeOrDryRun<Task>(ctx, command, client, spec);
        if (result.dryRun) {
          return;
        }
        await verifyTaskFields(client, input.projectId, result.data.id, {
          projectId: input.projectId,
          parentId: input.parentId,
          tags: input.tags,
        });
        ctx.printOk(command, result.data);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('update')
    .description('update a task')
    .argument('<taskId>')
    .requiredOption('--project <projectId>', 'project id')
    .option('--parent-id <parentId>', 'parent task id')
    .option('--title <title>', 'task title')
    .option('--content <content>', 'task content')
    .option('--desc <desc>', 'task description')
    .option('--all-day', 'all-day task')
    .option('--no-all-day', 'clear the all-day flag')
    .option('--start-date <date>', 'start date; null clears')
    .option('--due-date <date>', 'due date; null clears')
    .option('--time-zone <tz>', 'time zone')
    .option('--reminders <triggers>', 'reminder triggers, comma separated')
    .option('--repeat <rule>', 'repeat rule (RRULE)')
    .option('--repeat-from <mode>', 'repeat mode 0|1|2')
    .option('--priority <n>', 'priority 0|1|3|5')
    .option('--sort-order <n>', 'sort order')
    .option('--status <n>', 'status; use --status=-1 for abandon')
    .option('--completed-time <date>', 'completion time')
    .option('--items <json|csv>', 'checklist items')
    .option('--tags <tags>', 'tags, comma separated')
    .option('--column-id <columnId>', 'column id')
    .option('--column-name <name>', 'column name')
    .action(async (taskId: string, options: Record<string, unknown>) => {
      const command = 'task update';
      try {
        const client = openApiFor(ctx, command, deps);
        const projectId = options.project as string;
        const fields = definedOnly(taskWriteFields(options));
        let merged = fields;
        if (!ctx.dryRun) {
          const existing = await client.request<Task>(buildTaskGet(projectId, taskId));
          merged = {
            repeatFlag: fields.repeatFlag ?? existing.repeatFlag,
            startDate: fields.startDate ?? existing.startDate,
            dueDate: fields.dueDate ?? existing.dueDate,
            ...fields,
          };
        }
        const input: TaskUpdateInput = { ...merged, id: taskId, projectId };
        const result = await executeOrDryRun<Task>(ctx, command, client, buildTaskUpdate(input));
        if (!result.dryRun) {
          await verifyTaskFields(client, projectId, taskId, {
            title: input.title,
            content: input.content,
            dueDate: input.dueDate ?? undefined,
            priority: input.priority,
          });
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('complete')
    .description('complete a task')
    .argument('<projectId>')
    .argument('<taskId>')
    .action(async (projectId: string, taskId: string) => {
      const command = 'task complete';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskComplete(projectId, taskId),
        );
        if (!result.dryRun) {
          await verifyTaskFields(client, projectId, taskId, { status: 2 });
          ctx.printOk(command, { completed: true, projectId, taskId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('complete-batch')
    .description('complete up to 50 tasks in one official request')
    .option('--project <projectId>', 'project id; omitted means the Inbox')
    .requiredOption('--tasks <ids>', 'task ids, comma separated')
    .action(async (options: { project?: string; tasks: string }) => {
      const command = 'task complete-batch';
      try {
        const ids = options.tasks
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0);
        if (ids.length === 0) {
          ctx.fail(command, {
            code: 'USAGE',
            message: '--tasks must contain at least one task id',
          });
        }
        const kept = ids.slice(0, COMPLETE_BATCH_LIMIT);
        if (ids.length > COMPLETE_BATCH_LIMIT) {
          ctx.stderr.write(
            `warning: only the first ${COMPLETE_BATCH_LIMIT} task ids are completed\n`,
          );
        }
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskCompleteBatch(kept, options.project),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('delete')
    .description('delete a task; abandon is the recommended way to hide it')
    .argument('<projectId>')
    .argument('<taskId>')
    .action(async (projectId: string, taskId: string) => {
      const command = 'task delete';
      try {
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: 'task delete requires --yes',
            hint: `prefer \`${PROGRAM_NAME} task abandon <projectId> <taskId>\` to hide a task`,
          });
        }
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskDelete(projectId, taskId),
        );
        if (result.dryRun) {
          return;
        }

        let removed = true;
        try {
          await client.request<Task>(buildTaskGet(projectId, taskId));
          removed = false;
        } catch (error) {
          if (!(error instanceof HttpError) || error.status !== 404) {
            throw error;
          }
        }

        const data: TaskDeleteResult = removed
          ? { removed: true, note: 'task is no longer readable' }
          : { removed: false, note: 'server did not actually remove the task; use abandon instead' };
        ctx.printOk(command, data);
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('abandon')
    .description('abandon a task by setting status to -1')
    .argument('<projectId>')
    .argument('<taskId>')
    .action(async (projectId: string, taskId: string) => {
      const command = 'task abandon';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskAbandon(taskId, projectId),
        );
        if (!result.dryRun) {
          await verifyTaskFields(client, projectId, taskId, { status: -1 });
          ctx.printOk(command, { abandoned: true, projectId, taskId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('move')
    .description('move tasks between projects')
    .requiredOption('--from <projectId...>', 'source project ids')
    .requiredOption('--to <projectId...>', 'target project ids')
    .requiredOption('--task <taskId...>', 'task ids')
    .action(async (options: { from: string[]; to: string[]; task: string[] }) => {
      const command = 'task move';
      try {
        if (options.from.length !== options.to.length || options.from.length !== options.task.length) {
          ctx.fail(command, {
            code: 'USAGE',
            message: '--from, --to and --task must have the same number of values',
          });
        }
        const client = openApiFor(ctx, command, deps);
        if (!ctx.dryRun) {
          for (const projectId of [...options.from, ...options.to]) {
            await assertProjectExists(client, projectId, { envInboxId: deps.inboxId });
          }
        }
        const moves = options.from.map((fromProjectId, index) => ({
          fromProjectId,
          toProjectId: options.to[index],
          taskId: options.task[index],
        }));
        const result = await executeOrDryRun(ctx, command, client, buildTaskMove(moves));
        if (!result.dryRun) {
          for (const move of moves) {
            await verifyTaskFields(client, move.toProjectId, move.taskId, {
              projectId: move.toProjectId,
            });
          }
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('assign')
    .description('assign a task to a project member')
    .requiredOption('--project <projectId>', 'project id')
    .requiredOption('--task <taskId>', 'task id')
    .requiredOption('--assignee <username>', 'member username')
    .action(async (options: { project: string; task: string; assignee: string }) => {
      const command = 'task assign';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskAssign({
            projectId: options.project,
            taskId: options.task,
            assigneeUsername: options.assignee,
          }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  task
    .command('unassign')
    .description('remove a task assignment')
    .requiredOption('--project <projectId>', 'project id')
    .requiredOption('--task <taskId>', 'task id')
    .action(async (options: { project: string; task: string }) => {
      const command = 'task unassign';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildTaskUnassign({ projectId: options.project, taskId: options.task }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
