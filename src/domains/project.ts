import type { RequestSpec } from '../http/types.js';

/** A project as returned by `GET /project`, plus the synthetic Inbox entry. */
export interface Project {
  id: string;
  name: string;
  inbox?: boolean;
  [key: string]: unknown;
}

export function buildProjectGet(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}` };
}

export function buildProjectData(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/data` };
}
