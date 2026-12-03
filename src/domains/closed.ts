import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

function assertFullDateTime(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{4}|Z)?$/.test(value)) {
    throw new HttpError('USAGE', `${field} must be a full date-time, not a date`);
  }
}

/** The web endpoint reads Beijing wall-clock time as `yyyy-MM-dd HH:mm:ss`. */
function toClosedTime(value: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new HttpError('USAGE', 'closed range is not a valid date-time');
  }
  const shifted = new Date(parsed + 8 * 3_600_000);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
}

/**
 * Per-project completed-task history from the web API. The endpoint ignores a
 * `status` filter (it answers with an empty list), and an ISO timestamp in the
 * query makes it fail with 500, so both are converted here.
 */
export function buildClosedList(
  projectIds: string[],
  from: string,
  to: string,
): RequestSpec {
  if (projectIds.length === 0) {
    throw new HttpError('USAGE', 'closed list needs at least one project id');
  }
  assertFullDateTime(from, 'from');
  assertFullDateTime(to, 'to');
  return {
    method: 'GET',
    path: `/project/${projectIds.join(',')}/closed`,
    query: { from: toClosedTime(from), to: toClosedTime(to) },
  };
}
