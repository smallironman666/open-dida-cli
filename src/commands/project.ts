import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import { loadOpenapiToken } from '../config/store.js';
import { HttpError } from '../http/types.js';
import {
  buildProjectData,
  buildProjectGet,
  listProjectsWithInbox,
  readInboxData,
  resolveInboxId,
  type ApiClient,
  type InboxOptions,
} from '../domains/inbox.js';
import {
  buildColumnCreate,
  buildColumnList,
  buildColumnUpdate,
  buildProjectCreate,
  buildProjectDelete,
  buildProjectGroupCreate,
  buildProjectGroupDelete,
  buildProjectGroupList,
  buildProjectGroupUpdate,
  buildProjectInAll,
  buildProjectMembers,
  buildProjectUpdate,
  type Project,
} from '../domains/project.js';
import { OpenApiClient } from '../http/openapi-client.js';
import { OPENAPI_HINT, executeOrDryRun, failFrom, webFor } from './support.js';

export interface ProjectDeps extends InboxOptions {
  /** Injected OpenAPI client; tests pass a fake so no request reaches the network. */
  client?: ApiClient;
  /** Injected token reader; defaults to the stored OpenAPI token. */
  token?: string;
  /** Injected web-channel client for `in-all`. */
  web?: ApiClient;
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
      hint: OPENAPI_HINT,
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
        failFrom(ctx, command, error);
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
        failFrom(ctx, command, error);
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
        failFrom(ctx, command, error);
      }
    });

  project
    .command('members')
    .description('list project members')
    .argument('<projectId>')
    .action(async (projectId: string) => {
      const command = 'project members';
      try {
        const client = clientFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildProjectMembers(projectId)));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  project
    .command('create')
    .description('create a project')
    .requiredOption('--name <name>', 'project name')
    .option('--color <color>', 'project color')
    .option('--sort-order <n>', 'sort order')
    .option('--view-mode <mode>', 'list, kanban or timeline')
    .option('--kind <kind>', 'TASK or NOTE')
    .action(async (options: Record<string, string | undefined>) => {
      const command = 'project create';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildProjectCreate({
            name: options.name as string,
            color: options.color,
            sortOrder: options.sortOrder === undefined ? undefined : Number(options.sortOrder),
            viewMode: options.viewMode,
            kind: options.kind,
          }),
        );
        if (!result.dryRun) {
          const created = result.data as Project;
          const stored = await client.request<Project>(buildProjectGet(created.id));
          if (stored.name !== options.name) {
            throw new HttpError(
              'API',
              `project ${created.id} reads back with name ${JSON.stringify(stored.name)} instead of ${JSON.stringify(options.name)}`,
            );
          }
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  project
    .command('update')
    .description('update project fields')
    .argument('<projectId>')
    .option('--name <name>', 'project name')
    .option('--color <color>', 'project color')
    .option('--sort-order <n>', 'sort order')
    .option('--view-mode <mode>', 'list, kanban or timeline')
    .option('--kind <kind>', 'TASK or NOTE')
    .option('--group-id <groupId>', 'project group id')
    .option('--closed', 'archive the project')
    .option('--no-closed', 'unarchive the project')
    .action(async (projectId: string, options: Record<string, unknown>) => {
      const command = 'project update';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildProjectUpdate(projectId, {
            name: options.name as string | undefined,
            color: options.color as string | undefined,
            sortOrder: options.sortOrder === undefined ? undefined : Number(options.sortOrder),
            viewMode: options.viewMode as string | undefined,
            kind: options.kind as string | undefined,
            groupId: options.groupId as string | undefined,
            closed: options.closed as boolean | undefined,
          }),
        );
        if (!result.dryRun) {
          const stored = await client.request<Project>(buildProjectGet(projectId));
          const expectedName = options.name as string | undefined;
          if (expectedName !== undefined && stored.name !== expectedName) {
            throw new HttpError(
              'API',
              `project ${projectId} reads back with name ${JSON.stringify(stored.name)} instead of ${JSON.stringify(expectedName)}`,
            );
          }
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  project
    .command('delete')
    .description('delete a project')
    .argument('<projectId>')
    .action(async (projectId: string) => {
      const command = 'project delete';
      try {
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: 'project delete requires --yes',
            hint: 'add --yes to delete the project',
          });
        }
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(ctx, command, client, buildProjectDelete(projectId));
        if (!result.dryRun) {
          ctx.printOk(command, { deleted: true, projectId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  project
    .command('in-all')
    .description('toggle whether a project joins the today/all aggregate (web channel)')
    .argument('<projectId>')
    .option('--value <bool>', 'true or false', 'false')
    .action(async (projectId: string, options: { value: string }) => {
      const command = 'project in-all';
      try {
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: 'project in-all requires --yes',
            hint: 'add --yes after reviewing the target project',
          });
        }
        const value = options.value.toLowerCase();
        if (value !== 'true' && value !== 'false') {
          ctx.fail(command, { code: 'USAGE', message: '--value must be true or false' });
        }
        if (ctx.dryRun) {
          ctx.printOk(command, {
            dryRun: true,
            request: buildProjectInAll(projectId, value === 'true', { id: projectId }),
            note: 'the dry-run body carries only the project id; the real request merges the stored project profile',
          });
          return;
        }
        const web = deps.web ?? webFor(ctx, command, { web: deps.web });
        const snapshot = await web.request<{ projectProfiles?: Array<Record<string, unknown>> }>({
          method: 'GET',
          path: '/batch/check/0',
        });
        const profile = snapshot.projectProfiles?.find((item) => item.id === projectId);
        if (profile === undefined) {
          ctx.fail(command, {
            code: 'USAGE',
            message: `project profile not found in the web snapshot: ${projectId}`,
          });
        }
        const result = await executeOrDryRun(
          ctx,
          command,
          web,
          buildProjectInAll(projectId, value === 'true', profile),
        );
        if (!result.dryRun) {
          ctx.printOk(command, { updated: true, projectId, inAll: value === 'true' });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  const group = project.command('group').description('project groups');
  group
    .command('list')
    .description('list project groups')
    .action(async () => {
      const command = 'project group list';
      try {
        const client = clientFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildProjectGroupList()));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  group
    .command('create')
    .description('create a project group')
    .requiredOption('--name <name>', 'group name')
    .action(async (options: { name: string }) => {
      const command = 'project group create';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildProjectGroupCreate({ name: options.name }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  group
    .command('update')
    .description('update a project group')
    .argument('<groupId>')
    .requiredOption('--name <name>', 'group name')
    .action(async (groupId: string, options: { name: string }) => {
      const command = 'project group update';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildProjectGroupUpdate(groupId, { name: options.name }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  group
    .command('delete')
    .description('delete a project group')
    .argument('<groupId>')
    .action(async (groupId: string) => {
      const command = 'project group delete';
      try {
        if (!ctx.yes) {
          ctx.fail(command, { code: 'CONFIRMATION', message: 'project group delete requires --yes' });
        }
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildProjectGroupDelete(groupId),
        );
        if (!result.dryRun) {
          ctx.printOk(command, { deleted: true, groupId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  const column = project.command('column').description('kanban columns');
  column
    .command('list')
    .description('list columns')
    .argument('<projectId>')
    .action(async (projectId: string) => {
      const command = 'project column list';
      try {
        const client = clientFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildColumnList(projectId)));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  column
    .command('create')
    .description('create a column')
    .argument('<projectId>')
    .requiredOption('--name <name>', 'column name')
    .action(async (projectId: string, options: { name: string }) => {
      const command = 'project column create';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildColumnCreate(projectId, { name: options.name }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  column
    .command('update')
    .description('update a column')
    .argument('<projectId>')
    .argument('<columnId>')
    .requiredOption('--name <name>', 'column name')
    .action(async (projectId: string, columnId: string, options: { name: string }) => {
      const command = 'project column update';
      try {
        const client = clientFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildColumnUpdate(projectId, columnId, { name: options.name }),
        );
        if (!result.dryRun) {
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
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
        failFrom(ctx, command, error);
      }
    });
}
