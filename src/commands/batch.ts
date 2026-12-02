import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { runBatch } from '../domains/batch.js';
import { buildTaskCreate, buildTaskGet, type Task, type TaskCreateInput } from '../domains/task.js';
import { HttpError } from '../http/types.js';
import { assertProjectExists } from '../http/verify.js';
import { failFrom, openApiFor, type CommandDeps } from './support.js';

const BATCH_LIMIT = 50;

function readItems(path: string): TaskCreateInput[] {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new HttpError('USAGE', `batch file could not be read: ${path}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // The parser message quotes the file's first characters; keep it out of stderr.
    throw new HttpError('USAGE', `batch file is not valid JSON: ${path}`);
  }
  if (!Array.isArray(parsed)) {
    throw new HttpError('USAGE', `batch file must contain a JSON array: ${path}`);
  }
  return parsed as TaskCreateInput[];
}

export function registerBatch(
  program: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const batch = program.command('batch').description('orchestrate individual official requests');

  batch
    .command('create')
    .description('create tasks from a JSON array, one official request per item')
    .requiredOption('--file <path>', 'JSON file containing an array of task inputs')
    .option('--concurrency <n>', 'parallel requests; defaults to 1', '1')
    .action(async (options: { file: string; concurrency: string }) => {
      const command = 'batch create';
      try {
        const items = readItems(options.file);
        if (items.length > BATCH_LIMIT) {
          throw new HttpError(
            'USAGE',
            `batch size ${items.length} exceeds the limit of ${BATCH_LIMIT}`,
          );
        }
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: 'batch create requires --yes',
            hint: 'add --yes after reviewing the file and the limit',
          });
        }
        if (ctx.dryRun) {
          ctx.printOk(
            command,
            { dryRun: true, requests: items.map((item) => buildTaskCreate(item)) },
            { count: items.length },
          );
          return;
        }
        const client = openApiFor(ctx, command, deps);
        for (const projectId of new Set(items.map((item) => item.projectId))) {
          await assertProjectExists(client, projectId, { envInboxId: deps.inboxId });
        }
        const results = await runBatch(
          items,
          async (item) => {
            const created = await client.request<Task>(buildTaskCreate(item));
            const stored = await client.request<Task>(buildTaskGet(item.projectId, created.id));
            if (stored.projectId !== item.projectId) {
              throw new Error(
                `task ${created.id} landed in ${stored.projectId} instead of ${item.projectId}`,
              );
            }
            if (item.title !== undefined && stored.title !== item.title) {
              throw new Error(
                `task ${created.id} reads back with title ${JSON.stringify(stored.title)} instead of ${JSON.stringify(item.title)}`,
              );
            }
            return stored;
          },
          {
            limit: BATCH_LIMIT,
            concurrency: Number(options.concurrency),
          },
        );
        ctx.printOk(command, results, {
          count: results.length,
          failed: results.filter((item) => !item.ok).length,
        });
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });
}
