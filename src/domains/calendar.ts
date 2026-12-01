import type { RequestSpec } from '../http/types.js';

export interface CalendarEventQuery {
  accountId?: string;
  begin?: string;
  end?: string;
}

export function buildCalendarAccountList(): RequestSpec {
  return { method: 'GET', path: '/calendar/account' };
}

export function buildCalendarEventQuery(query?: CalendarEventQuery): RequestSpec {
  const spec: RequestSpec = { method: 'POST', path: '/calendar/event/query' };
  if (query !== undefined) {
    spec.body = Object.fromEntries(
      Object.entries(query).filter(([, value]) => value !== undefined),
    );
  }
  return spec;
}
