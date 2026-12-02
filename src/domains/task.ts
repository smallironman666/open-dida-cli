import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';
import { listProjectsWithInbox, type ApiClient, type InboxOptions } from './inbox.js';

/** A task as returned by the OpenAPI. Only the fields the CLI relies on. */
export interface Task {
  id: string;
  projectId: string;
  title: string;
  status?: number;
  dueDate?: string;
  completedTime?: string;
  tags?: string[];
  repeatFlag?: string;
  startDate?: string;
  [key: string]: unknown;
}

export interface TaskSearchInput {
  keywords?: string;
  projectIds?: string[];
  startDate?: string;
  endDate?: string;
  tags?: string[];
  status?: number[];
}

export interface TaskFilter {
  projectIds?: string[];
  startDate?: string;
  endDate?: string;
  priority?: number[];
  tag?: string[];
  kind?: string[];
  status?: number[];
}

export interface CompletedFilter {
  from?: string;
  to?: string;
  projectIds?: string[];
}

export interface TaskCreateInput {
  title: string;
  projectId: string;
  parentId?: string;
  content?: string;
  desc?: string;
  isAllDay?: boolean;
  startDate?: string | null;
  dueDate?: string | null;
  timeZone?: string;
  reminders?: string[];
  repeatFlag?: string;
  repeatFrom?: string;
  priority?: number;
  sortOrder?: number;
  items?: unknown[];
  tags?: string[];
}

export interface TaskUpdateInput extends Partial<TaskCreateInput> {
  id: string;
  projectId: string;
  status?: number;
  completedTime?: string;
  columnId?: string;
  columnName?: string;
}

export interface TaskMoveInput {
  fromProjectId: string;
  toProjectId: string;
  taskId: string;
}

export interface TaskAssignInput {
  projectId: string;
  taskId: string;
  assigneeUsername: string;
}

export interface TaskUnassignInput {
  projectId: string;
  taskId: string;
}

export function buildTaskGet(projectId: string, taskId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/task/${taskId}` };
}

export function buildProjectTasks(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/data` };
}

export function buildTaskSearch(input: TaskSearchInput): RequestSpec {
  const body = compact({
    keywords: input.keywords,
    projectIds: input.projectIds,
    tags: input.tags,
    status: input.status,
    dueFrom: input.startDate,
    dueTo: input.endDate,
  });
  return { method: 'POST', path: '/task/search', body };
}

export function buildTaskFilter(filter: TaskFilter): RequestSpec {
  return { method: 'POST', path: '/task/filter', body: compact(filter) };
}

export function buildTaskCompleted(filter: CompletedFilter): RequestSpec {
  return {
    method: 'POST',
    path: '/task/completed',
    body: compact({
      projectIds: filter.projectIds,
      startDate: filter.from,
      endDate: filter.to,
    }),
  };
}

function compact(value: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined && item !== null),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tasksFromProjectData(payload: unknown): Task[] {
  if (!isRecord(payload) || !Array.isArray(payload.tasks)) {
    return [];
  }
  return payload.tasks.filter((item): item is Task => isRecord(item) && typeof item.id === 'string');
}

/** Lists tasks across every project and the Inbox, deduplicated by id. */
export async function listAllTasks(
  client: ApiClient,
  options: InboxOptions = {},
): Promise<Task[]> {
  const projects = await listProjectsWithInbox(client, options);
  const merged: Task[] = [];
  const seen = new Set<string>();

  for (const project of projects) {
    const payload = await client.request<unknown>(buildProjectTasks(project.id));
    for (const task of tasksFromProjectData(payload)) {
      const id = task.id;
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
      merged.push(task.projectId === undefined ? { ...task, projectId: project.id } : task);
    }
  }

  return merged;
}

export function assertValidDate(value: string | undefined, field: string): void {
  if (value === undefined) {
    return;
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
  if (!dateOnly.test(value) && !dateTime.test(value)) {
    throw new HttpError(
      'USAGE',
      `${field} must be YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ`,
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new HttpError('USAGE', `${field} is not a valid date`);
  }
}

/** The stable subset shown by `task get`. */
export function pickTaskFields(task: Task): Partial<Task> {
  const keys: Array<keyof Task> = ['id', 'title', 'projectId', 'status', 'dueDate', 'tags'];
  return Object.fromEntries(keys.filter((key) => task[key] !== undefined).map((key) => [key, task[key]]));
}


export function buildTaskCreate(input: TaskCreateInput): RequestSpec {
  return { method: 'POST', path: '/task', body: input };
}

export function buildTaskUpdate(input: TaskUpdateInput): RequestSpec {
  return { method: 'POST', path: `/task/${input.id}`, body: input };
}

export function buildTaskComplete(projectId: string, taskId: string): RequestSpec {
  return { method: 'POST', path: `/project/${projectId}/task/${taskId}/complete` };
}

/**
 * Completes up to 50 tasks in one official call. The official CLI uses the same
 * endpoint with `{ projectId, taskIds }`; an omitted project means the Inbox.
 */
export function buildTaskCompleteBatch(taskIds: string[], projectId?: string): RequestSpec {
  return {
    method: 'POST',
    path: '/task/completeTasks',
    body: compact({ projectId, taskIds }),
  };
}

export function buildTaskAbandon(taskId: string, projectId?: string): RequestSpec {
  return {
    method: 'POST',
    path: `/task/${taskId}`,
    body: compact({ id: taskId, projectId, status: -1 }),
  };
}

export function buildTaskMove(input: TaskMoveInput | TaskMoveInput[]): RequestSpec {
  return {
    method: 'POST',
    path: '/task/move',
    body: Array.isArray(input) ? input : [input],
  };
}

export function buildTaskAssign(input: TaskAssignInput): RequestSpec {
  return { method: 'POST', path: '/task/assign', body: input };
}

export function buildTaskUnassign(input: TaskUnassignInput): RequestSpec {
  return { method: 'POST', path: '/task/unassign', body: input };
}


export interface TaskDeleteResult {
  removed: boolean;
  note: string;
}

export function buildTaskDelete(projectId: string, taskId: string): RequestSpec {
  return { method: 'DELETE', path: `/project/${projectId}/task/${taskId}` };
}
