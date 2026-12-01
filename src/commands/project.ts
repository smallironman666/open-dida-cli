import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { loadOpenapiToken } from '../config/store.js';
import {
  buildProjectData,
  buildProjectGet,
  listProjectsWithInbox,
  readInboxData,
  resolveInboxId,
  type ApiClient,
  type InboxOptions,
} from '../domains/inbox.js';
import { OpenApiClient } from '../http/openapi-client.js';
import { HttpError } from '../http/types.js';

export interface ProjectDeps extends InboxOptions {
  /** Injected client; tests pass a fake so no request reaches the network. */
  client?: ApiClient;
  /** Injected token reader; defaults to the stored OpenAPI token. */
  token?: string;
}

const TOKEN_HINT =
  'store the OpenAPI token first: odida auth token --token-stdin < token.txt';

function failWith(ctx: CommandContext, command: string, error: unknown): never {
  if (error instanceof HttpError) {
    ctx.fail(command, {
      code: error.code,
      message: error.message,
      hint: error.code === 'AUTH' ? TOKEN_HINT : undefined,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  ctx.fail(command, { code: 'API', message });
}

function clientFor(ctx: CommandContext, command: string, deps: ProjectDeps): ApiClient {
  if (deps.client !== undefined) {
    return deps.client;
  }

  const token = deps.token ?? loadOpenapiToken();
  if (token === undefined) {
    ctx.fail(command, {
      code: 'AUTH',
      message: 'no OpenAPI token is stored',
      hint: TOKEN_HINT,
    });
  }
  return new OpenApiClient(token);
}

export function registerProject(
  program: Command,
  ctx: CommandContext,
  deps: ProjectDeps = {},
): void {
  const project = program.command('project').description('read Dida365 projects and the Inbox');

  project
    .command('list')
    .description('list every project, including Inbox')
    .action(async () => {
      const command = 'project list';
      try {
        const client = clientFor(ctx, command, deps);
        const inboxId = await resolveInboxId(client, deps);
        const projects = await listProjectsWithInbox(client, deps);
        ctx.printOk(command, projects, { inboxId });
      } catch (error) {
        failWith(ctx, command, error);
      }
    });

  project
    .command('get')
    .description('read one project')
    .argument('<projectId>', 'project id')
    .action(async (projectId: string) => {
      const command = 'project get';
      try {
        const client = clientFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildProjectGet(projectId)));
      } catch (error) {
        failWith(ctx, command, error);
      }
    });

  project
    .command('data')
    .description('read one project with its tasks and columns')
    .argument('<projectId>', 'project id')
    .action(async (projectId: string) => {
      const command = 'project data';
      try {
        const client = clientFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildProjectData(projectId)));
      } catch (error) {
        failWith(ctx, command, error);
      }
    });

  const inbox = program.command('inbox').description('read the Dida365 Inbox');

  inbox
    .command('tasks')
    .description('read every task in the Inbox')
    .action(async () => {
      const command = 'inbox tasks';
      try {
        const client = clientFor(ctx, command, deps);
        const inboxId = await resolveInboxId(client, deps);
        ctx.printOk(command, await readInboxData(client, deps), { inboxId });
      } catch (error) {
        failWith(ctx, command, error);
      }
    });
}
