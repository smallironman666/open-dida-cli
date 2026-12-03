import { HttpError } from '../http/types.js';
import type { RequestSpec } from '../http/types.js';
import { buildProjectData, type Project } from './project.js';

export { buildProjectData, buildProjectGet } from './project.js';
export type { Project } from './project.js';

/** The subset of the OpenAPI client the domain layer depends on. */
export interface ApiClient {
  request<T>(spec: RequestSpec): Promise<T>;
}

export interface InboxOptions {
  /** Inbox project id to use when the profile carries no user id. */
  envInboxId?: string;
}

const INBOX_PREFIX = 'inbox';
const INBOX_ALIAS = 'inbox';
const INBOX_NAME = 'Inbox';

/** Inbox ids are stable for the lifetime of a client, so resolve once. */
const inboxCache = new WeakMap<ApiClient, string>();
/** The data read during resolution is reused by `inbox tasks`. */
const inboxDataCache = new WeakMap<ApiClient, unknown>();

export function buildInboxData(inboxId: string): RequestSpec {
  return buildProjectData(inboxId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads the Inbox payload and derives the account's real Inbox project id. */
async function probeInbox(
  client: ApiClient,
  candidate: string,
): Promise<{ id: string; data: unknown }> {
  const data = await client.request<unknown>(buildInboxData(candidate));
  return { id: inboxIdFromData(data) ?? candidate, data };
}

/**
 * The official API resolves the literal `inbox` alias but has no endpoint that
 * returns the account user id, so the real id comes from the Inbox tasks.
 */
function inboxIdFromData(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.tasks)) {
    return undefined;
  }
  for (const task of payload.tasks) {
    if (isRecord(task) && typeof task.projectId === 'string' && task.projectId.startsWith(INBOX_PREFIX)) {
      return task.projectId;
    }
  }
  return undefined;
}

function injectedInboxId(options: InboxOptions): string | undefined {
  const explicit = options.envInboxId?.trim();
  if (explicit !== undefined && explicit.length > 0) {
    return explicit;
  }
  const fromEnv = process.env.DIDA_INBOX_ID?.trim();
  return fromEnv !== undefined && fromEnv.length > 0 ? fromEnv : undefined;
}

/**
 * Resolves the Inbox project id. An injected id wins; otherwise the `inbox`
 * alias is read and its tasks reveal the real id. An empty Inbox keeps the
 * alias, which the official API accepts on task paths.
 */
export async function resolveInboxId(
  client: ApiClient,
  options: InboxOptions = {},
): Promise<string> {
  const cached = inboxCache.get(client);
  if (cached !== undefined) {
    return cached;
  }

  const injected = injectedInboxId(options);
  const candidates = injected !== undefined ? [injected] : [INBOX_ALIAS, `${INBOX_ALIAS}0`];

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const { id, data } = await probeInbox(client, candidate);
      inboxDataCache.set(client, data);
      inboxCache.set(client, id);
      return id;
    } catch (error) {
      lastError = error;
    }
  }

  throw new HttpError(
    'AUTH',
    'cannot determine the Inbox project id: the inbox data endpoint is not readable and DIDA_INBOX_ID is not set',
    { cause: lastError },
  );
}

/**
 * Returns the Inbox payload. Resolution already read it once, so a command
 * that only needs the tasks does not issue a second request.
 */
export async function readInboxData(client: ApiClient, options: InboxOptions = {}): Promise<unknown> {
  const inboxId = await resolveInboxId(client, options);
  if (inboxDataCache.has(client)) {
    return inboxDataCache.get(client);
  }
  return client.request<unknown>(buildInboxData(inboxId));
}

function normalizeProjects(payload: unknown): Project[] {
  const list = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.projects)
      ? payload.projects
      : [];

  return list.filter((item): item is Project => isRecord(item) && typeof item.id === 'string');
}

/**
 * Reads the project list and appends the Inbox entry. `GET /project` omits
 * Inbox, and an Inbox id already present in the payload is never duplicated.
 */
export async function listProjectsWithInbox(
  client: ApiClient,
  options: InboxOptions = {},
): Promise<Project[]> {
  const inboxId = await resolveInboxId(client, options);
  const projects = normalizeProjects(await client.request<unknown>({ method: 'GET', path: '/project' }));

  if (projects.some((project) => project.id === inboxId)) {
    return projects.map((project) =>
      project.id === inboxId ? { ...project, name: project.name || INBOX_NAME, inbox: true } : project,
    );
  }

  return [...projects, { id: inboxId, name: INBOX_NAME, inbox: true }];
}
