import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

export interface Comment {
  id: string;
  title: string;
  [key: string]: unknown;
}

function validateContent(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    throw new HttpError('USAGE', 'comment content must not be empty');
  }
  return trimmed;
}

export function buildCommentList(projectId: string, taskId: string): RequestSpec {
  return { method: 'GET', path: `/project/${projectId}/task/${taskId}/comments` };
}

export function buildCommentAdd(
  projectId: string,
  taskId: string,
  content: string,
): RequestSpec {
  return {
    method: 'POST',
    path: `/project/${projectId}/task/${taskId}/comment`,
    body: { title: validateContent(content) },
  };
}

export function buildCommentDelete(
  projectId: string,
  taskId: string,
  commentId: string,
): RequestSpec {
  return {
    method: 'DELETE',
    path: `/project/${projectId}/task/${taskId}/comment/${commentId}`,
  };
}

/** Private web-channel update; the request body mirrors the official one. */
export function buildCommentUpdate(
  projectId: string,
  taskId: string,
  commentId: string,
  content: string,
): RequestSpec {
  return {
    method: 'PUT',
    path: `/project/${projectId}/task/${taskId}/comment/${commentId}`,
    body: { id: commentId, title: validateContent(content) },
  };
}
