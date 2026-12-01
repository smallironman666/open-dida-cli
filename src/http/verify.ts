import { redact } from '../cli/redact.js';
import type { ApiClient } from '../commands/support.js';
import { listProjectsWithInbox, type InboxOptions } from '../domains/inbox.js';
import { buildTaskGet, type Task } from '../domains/task.js';
import { HttpError } from './types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Rejects a project id that is neither a real project nor the Inbox before a
 * write is sent. This is what keeps an invalid id from silently falling back
 * to the Inbox server-side.
 */
export async function assertProjectExists(
  client: ApiClient,
  projectId: string,
  options: InboxOptions = {},
): Promise<void> {
  const projects = await listProjectsWithInbox(client, options);
  if (!projects.some((project) => project.id === projectId)) {
    throw new HttpError('USAGE', `project does not exist: ${projectId}`);
  }
}

/**
 * Reads the task back and compares each expected field. A missing field is
 * treated as `undefined`; the error carries the redacted expected and actual
 * objects so an agent can see what the server stored.
 */
export async function verifyTaskFields(
  client: ApiClient,
  projectId: string,
  taskId: string,
  expected: Partial<Task>,
): Promise<Task> {
  const actual = await client.request<Task>(buildTaskGet(projectId, taskId));
  const mismatches: Array<{ field: string; expected: unknown; actual: unknown }> = [];

  for (const [field, value] of Object.entries(expected)) {
    if (value === undefined) {
      continue;
    }
    const actualValue = isRecord(actual) ? actual[field] : undefined;
    if (JSON.stringify(actualValue) !== JSON.stringify(value)) {
      mismatches.push({ field, expected: value, actual: actualValue });
    }
  }

  if (mismatches.length > 0) {
    throw new HttpError(
      'API',
      `task readback mismatch: ${JSON.stringify(redact({ expected, actual, mismatches }))}`,
    );
  }

  return actual;
}
