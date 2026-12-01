import { HttpError } from '../http/types.js';
import type { RequestSpec } from '../http/types.js';

/** The subset of the OpenAPI client the domain layer depends on. */
export interface ApiClient {
  request<T>(spec: RequestSpec): Promise<T>;
}

/** A project as returned by `GET /project`, plus the synthetic Inbox entry. */
export interface Project {
  id: string;
  name: string;
  inbox?: boolean;
  [key: string]: unknown;
}

export interface InboxOptions {
  /** Inbox project id to use when the profile carries no user id. */
  envInboxId?: string;
}

const INBOX_PREFIX = 'inbox';
const INBOX_NAME = 'Inbox';

/** Inbox ids are stable for the lifetime of a client, so resolve once. */
const inboxCache = new WeakMap<ApiClient, string>();
/** The data read during resolution is reused by `inbox tasks`. */
const inboxDataCache = new WeakMap<ApiClient, unknown>();

export function buildProjectGet(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}` };
}

export function buildProjectData(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/data` };
}

export function buildInboxData(inboxId: string): RequestSpec {
  return { method: 'GET', path: `/project/${inboxId}/data` };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Accepts the userId spellings seen across profile payloads. */
function readUserId(payload: unknown): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  for (const key of ['userId', 'user_id', 'id']) {
    const value = payload[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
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
 * Resolves the Inbox project id. The profile is the only source of the user
 * id; `inbox0` is used only when it was injected explicitly. The candidate is
 * verified against its data endpoint before it is cached.
 */
export async function resolveInboxId(
  client: ApiClient,
  options: InboxOptions = {},
): Promise<string> {
  const cached = inboxCache.get(client);
  if (cached !== undefined) {
    return cached;
  }

  let fromProfile: string | undefined;
  try {
    const profile = await client.request<unknown>({ method: 'GET', path: '/user/profile' });
    const userId = readUserId(profile);
    if (userId !== undefined) {
      fromProfile = `${INBOX_PREFIX}${userId}`;
    }
  } catch (error) {
    // A missing profile endpoint must not hide an explicitly injected id.
    if (injectedInboxId(options) === undefined) {
      throw new HttpError(
        'AUTH',
        'cannot determine the Inbox project id: the user profile is not readable and DIDA_INBOX_ID is not set',
        { cause: error },
      );
    }
  }

  if (fromProfile !== undefined) {
    inboxCache.set(client, fromProfile);
    return fromProfile;
  }

  const injected = injectedInboxId(options);
  if (injected === undefined) {
    throw new HttpError(
      'AUTH',
      'cannot determine the Inbox project id: the profile has no user id and DIDA_INBOX_ID is not set',
    );
  }

  // An injected id is not derived from the account, so prove it is readable
  // before caching it and reuse that payload for `inbox tasks`.
  try {
    inboxDataCache.set(client, await client.request<unknown>(buildInboxData(injected)));
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError('AUTH', `cannot read the Inbox project data for ${injected}`, {
      cause: error,
    });
  }

  inboxCache.set(client, injected);
  return injected;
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
