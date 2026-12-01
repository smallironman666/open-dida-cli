import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

function assertFullDateTime(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{4}|Z)?$/.test(value)) {
    throw new HttpError('USAGE', `${field} must be a full date-time, not a date`);
  }
}

/**
 * Web-only closed history. It covers abandoned tasks; completed tasks stay on
 * the official `/task/completed` endpoint.
 */
export function buildClosedList(
  projectIds: string[],
  from: string,
  to: string,
  status: string | number,
): RequestSpec {
  if (projectIds.length === 0) {
    throw new HttpError('USAGE', 'closed list needs at least one project id');
  }
  assertFullDateTime(from, 'from');
  assertFullDateTime(to, 'to');
  return {
    method: 'GET',
    path: `/project/${projectIds.join(',')}/closed`,
    query: { from, to, status },
  };
}
