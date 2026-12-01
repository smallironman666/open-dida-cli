import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

export interface FocusWriteInput {
  type: number;
  startTime?: string;
  endTime?: string;
  taskId?: string;
  note?: string;
  tasks?: unknown[];
  status?: number;
  pauseDuration?: number;
  adjustTime?: number;
  added?: boolean;
  duration?: number;
  relationType?: number[];
}

export const MAX_FOCUS_RANGE_DAYS = 30;

export function parseFocusType(value: string | number): number {
  if (value === 'pomodoro' || value === 0 || value === '0') {
    return 0;
  }
  if (value === 'timing' || value === 1 || value === '1') {
    return 1;
  }
  throw new HttpError('USAGE', 'focus type must be 0|pomodoro or 1|timing');
}

export function assertFocusRange(from: string, to: string): void {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new HttpError('USAGE', 'focus range dates must be valid');
  }
  if (end.getTime() < start.getTime()) {
    throw new HttpError('USAGE', 'focus range end must not be before start');
  }
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  if (days > MAX_FOCUS_RANGE_DAYS) {
    throw new HttpError('USAGE', `focus range must not exceed ${MAX_FOCUS_RANGE_DAYS} days`);
  }
}

export function buildFocusGet(focusId: string, type: number): RequestSpec {
  return { method: 'GET', path: `/focus/${focusId}`, query: { type } };
}

export function buildFocusList(from: string, to: string, type: number): RequestSpec {
  assertFocusRange(from, to);
  return { method: 'GET', path: '/focus', query: { from, to, type } };
}

export function buildFocusCreate(input: FocusWriteInput): RequestSpec {
  return { method: 'POST', path: '/focus', body: input };
}

export function buildFocusUpdate(focusId: string, input: FocusWriteInput): RequestSpec {
  return { method: 'POST', path: `/focus/${focusId}`, body: input };
}

export function buildFocusDelete(focusId: string, type: number): RequestSpec {
  return { method: 'DELETE', path: `/focus/${focusId}`, query: { type } };
}
