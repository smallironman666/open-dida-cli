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

export interface ProjectCreateInput {
  name: string;
  color?: string;
  sortOrder?: number;
  viewMode?: string;
  kind?: string;
}

export interface ProjectUpdateInput {
  name?: string;
  color?: string;
  sortOrder?: number;
  viewMode?: string;
  kind?: string;
  groupId?: string;
  closed?: boolean;
}

export interface ProjectGroupInput {
  name: string;
}

export interface ColumnInput {
  name: string;
}

export function buildProjectList(): RequestSpec {
  return { method: 'GET', path: '/project' };
}

export function buildProjectMembers(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/members` };
}

export function buildProjectCreate(input: ProjectCreateInput): RequestSpec {
  return { method: 'POST', path: '/project', body: input };
}

export function buildProjectUpdate(projectId: string, input: ProjectUpdateInput): RequestSpec {
  return { method: 'POST', path: `/project/${projectId}`, body: input };
}

export function buildProjectDelete(projectId: string): RequestSpec {
  return { method: 'DELETE', path: `/project/${projectId}` };
}

export function buildProjectGroupList(): RequestSpec {
  return { method: 'GET', path: '/project/group' };
}

export function buildProjectGroupCreate(input: ProjectGroupInput): RequestSpec {
  return { method: 'POST', path: '/project/group', body: input };
}

export function buildProjectGroupUpdate(groupId: string, input: ProjectGroupInput): RequestSpec {
  return { method: 'POST', path: `/project/group/${groupId}`, body: input };
}

export function buildProjectGroupDelete(groupId: string): RequestSpec {
  return { method: 'DELETE', path: `/project/group/${groupId}` };
}

export function buildColumnList(projectId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/column` };
}

export function buildColumnCreate(projectId: string, input: ColumnInput): RequestSpec {
  return { method: 'POST', path: `/project/${projectId}/column`, body: input };
}

export function buildColumnUpdate(
  projectId: string,
  columnId: string,
  input: ColumnInput,
): RequestSpec {
  return {
    method: 'POST',
    path: `/project/${projectId}/column/${columnId}`,
    body: input,
  };
}

/**
 * Web-channel toggle that controls whether a project joins the "today/all"
 * aggregate. The server replaces the whole profile, so every existing field
 * must be sent back with only `inAll` changed.
 */
export function buildProjectInAll(
  projectId: string,
  inAll: boolean,
  fullProfile: Record<string, unknown>,
): RequestSpec {
  return {
    method: 'POST',
    path: '/batch/project',
    body: { ...fullProfile, id: projectId, inAll },
  };
}
