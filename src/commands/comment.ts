import type { Command } from 'commander';
import type { CommandContext } from '../cli/context.js';
import {
  buildCommentAdd,
  buildCommentDelete,
  buildCommentList,
  buildCommentUpdate,
  type Comment,
} from '../domains/comment.js';
import { HttpError } from '../http/types.js';
import { executeOrDryRun, failFrom, openApiFor, webFor, type CommandDeps } from './support.js';

export function registerComment(
  task: Command,
  ctx: CommandContext,
  deps: CommandDeps = {},
): void {
  const comment = task.command('comment').description('read and write task comments');

  comment
    .command('list')
    .description('list comments on a task')
    .argument('<projectId>')
    .argument('<taskId>')
    .action(async (projectId: string, taskId: string) => {
      const command = 'task comment list';
      try {
        const client = openApiFor(ctx, command, deps);
        ctx.printOk(command, await client.request(buildCommentList(projectId, taskId)));
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  comment
    .command('add')
    .description('add a comment to a task')
    .argument('<projectId>')
    .argument('<taskId>')
    .requiredOption('--content <content>', 'comment content')
    .action(async (projectId: string, taskId: string, options: { content: string }) => {
      const command = 'task comment add';
      try {
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildCommentAdd(projectId, taskId, options.content),
        );
        if (!result.dryRun) {
          const created = result.data as Comment;
          const comments = await client.request<Comment[]>(buildCommentList(projectId, taskId));
          if (!comments.some((item) => item.id === created.id)) {
            throw new HttpError('API', `comment ${created.id} is not readable after the add`);
          }
          ctx.printOk(command, result.data);
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  comment
    .command('delete')
    .description('delete a task comment')
    .argument('<projectId>')
    .argument('<taskId>')
    .argument('<commentId>')
    .action(async (projectId: string, taskId: string, commentId: string) => {
      const command = 'task comment delete';
      try {
        if (!ctx.yes) {
          ctx.fail(command, {
            code: 'CONFIRMATION',
            message: 'task comment delete requires --yes',
            hint: 'add --yes to delete the comment',
          });
        }
        const client = openApiFor(ctx, command, deps);
        const result = await executeOrDryRun(
          ctx,
          command,
          client,
          buildCommentDelete(projectId, taskId, commentId),
        );
        if (!result.dryRun) {
          const comments = await client.request<Comment[]>(buildCommentList(projectId, taskId));
          if (comments.some((item) => item.id === commentId)) {
            throw new HttpError('API', `comment ${commentId} is still readable after the delete`);
          }
          ctx.printOk(command, { deleted: true, commentId });
        }
      } catch (error) {
        failFrom(ctx, command, error);
      }
    });

  comment
    .command('update')
    .description('update a comment through the web channel')
    .argument('<projectId>')
    .argument('<taskId>')
    .argument('<commentId>')
    .requiredOption('--content <content>', 'new comment content')
    .action(
      async (
        projectId: string,
        taskId: string,
        commentId: string,
        options: { content: string },
      ) => {
        const command = 'task comment update';
        try {
          if (ctx.dryRun) {
            const spec = buildCommentUpdate(projectId, taskId, commentId, options.content);
            ctx.printOk(command, { dryRun: true, request: spec });
            return;
          }
          const openapi = openApiFor(ctx, command, deps);
          const comments = await openapi.request<Comment[]>(
            buildCommentList(projectId, taskId),
          );
          const existing = comments.find((item) => item.id === commentId);
          const web = webFor(ctx, command, deps);
          const spec = buildCommentUpdate(projectId, taskId, commentId, options.content);
          if (existing !== undefined) {
            spec.body = { ...existing, ...(spec.body as object), id: commentId };
          }
          ctx.printOk(command, await web.request(spec));
        } catch (error) {
          failFrom(ctx, command, error);
        }
      },
    );
}
