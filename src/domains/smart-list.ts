import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

export interface SmartListOperation {
  id?: string;
  name?: string;
  rule: string;
  [key: string]: unknown;
}

/** Reads the whole web snapshot; the smart lists live in its `filters` key. */
export function buildSmartListSync(): RequestSpec {
  return { method: 'GET', path: '/batch/check/0' };
}

/** Writes one smart-list definition through the private batch endpoint. */
export function buildSmartListWrite(op: SmartListOperation): RequestSpec {
  if (typeof op.rule !== 'string') {
    throw new HttpError('USAGE', 'smart-list rule must be a JSON string');
  }
  try {
    JSON.parse(op.rule);
  } catch {
    throw new HttpError('USAGE', 'smart-list rule must be valid JSON');
  }
  return { method: 'POST', path: '/batch/filter', body: op };
}
