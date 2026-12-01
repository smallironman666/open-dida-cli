import type { RequestSpec } from '../http/types.js';
import { HttpError } from '../http/types.js';

export interface HabitWriteInput {
  name?: string;
  iconRes?: string;
  color?: string;
  sortOrder?: number;
  status?: number;
  encouragement?: string;
  type?: string;
  goal?: number;
  step?: number;
  unit?: string;
  repeatRule?: string;
  reminders?: string[];
  recordEnable?: boolean;
  sectionId?: string;
  targetDays?: number;
  targetStartDate?: number;
  completedCycles?: number;
  exDates?: string[];
  style?: number;
}

export interface HabitCheckinInput {
  stamp: number;
  time?: string;
  opTime?: string;
  value?: number;
  goal?: number;
  status?: number;
}

export function assertStamp(value: string, field = 'stamp'): number {
  if (!/^\d{8}$/.test(value)) {
    throw new HttpError('USAGE', `${field} must be YYYYMMDD`);
  }
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new HttpError('USAGE', `${field} must be a valid YYYYMMDD date`);
  }
  return Number(value);
}

export function buildHabitGet(habitId: string): RequestSpec {
  return { method: 'GET', path: `/habit/${habitId}` };
}

export function buildHabitList(): RequestSpec {
  return { method: 'GET', path: '/habit' };
}

export function buildHabitSections(): RequestSpec {
  return { method: 'GET', path: '/habit/sections' };
}

export function buildHabitCreate(input: HabitWriteInput): RequestSpec {
  return { method: 'POST', path: '/habit', body: input };
}

export function buildHabitUpdate(habitId: string, input: HabitWriteInput): RequestSpec {
  return { method: 'POST', path: `/habit/${habitId}`, body: input };
}

export function buildHabitCheckin(habitId: string, input: HabitCheckinInput): RequestSpec {
  return { method: 'POST', path: `/habit/${habitId}/checkin`, body: input };
}

export function buildHabitCheckins(
  habitIds: string[],
  from: number,
  to: number,
): RequestSpec {
  return {
    method: 'GET',
    path: '/habit/checkins',
    query: { habitIds: habitIds.join(','), from, to },
  };
}
