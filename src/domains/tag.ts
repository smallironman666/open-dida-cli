import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

export interface TagCreateInput {
  name: string;
  label: string;
  color?: string;
  sortOrder?: number;
  sortType?: string;
  parent?: string;
}

export interface TagUpdateInput {
  name: string;
  color?: string;
  sortOrder?: number;
  sortType?: string;
  parent?: string;
  type?: number;
}

const TAG_NAME_PATTERN = /^[^\s#/|]+$/;
const MAX_TAG_LENGTH = 64;

export function validateTagName(name: string): void {
  if (name.length === 0) {
    throw new HttpError('USAGE', 'tag name must not be empty');
  }
  if (name.length > MAX_TAG_LENGTH) {
    throw new HttpError('USAGE', `tag name must be at most ${MAX_TAG_LENGTH} characters`);
  }
  if (!TAG_NAME_PATTERN.test(name)) {
    throw new HttpError('USAGE', 'tag name must not contain whitespace, #, / or |');
  }
}

export function buildTagList(): RequestSpec {
  return { method: 'GET', path: '/tag' };
}

export function buildTagCreate(input: TagCreateInput): RequestSpec {
  validateTagName(input.name);
  const name = input.name.toLowerCase();
  if (input.label.toLowerCase() !== name) {
    throw new HttpError('USAGE', 'label must equal name when both are lowercased');
  }
  return {
    method: 'POST',
    path: '/tag',
    body: { ...input, name },
  };
}

export function buildTagUpdate(input: TagUpdateInput): RequestSpec {
  validateTagName(input.name);
  return { method: 'PUT', path: '/tag', body: input };
}

export function buildTagRename(
  oldName: string,
  newName: string,
  scope = 0,
): RequestSpec {
  validateTagName(oldName);
  validateTagName(newName);
  return {
    method: 'PUT',
    path: '/tag/rename',
    query: { scope },
    body: { name: oldName, newName },
  };
}

export function buildTagDelete(name: string, scope = 0): RequestSpec {
  validateTagName(name);
  return {
    method: 'DELETE',
    path: '/tag/delete',
    query: { scope },
    body: { name },
  };
}

/** Private web-channel merge; names are validated like the official channel. */
export function buildTagMerge(from: string, to: string): RequestSpec {
  validateTagName(from);
  validateTagName(to);
  return { method: 'PUT', path: '/tag/merge', body: { from, to } };
}

export function tagDeleteWarning(name: string, scope: number): string {
  if (scope === 1) {
    return `scope=1 保留标签记录：仅从非共享任务移除 ${name} 关联`;
  }
  return `scope=0 标签库删除：将删除 ${name}，并从全部可访问任务移除该标签`;
}
