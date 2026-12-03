import { describe, expect, it } from 'vitest';
import {
  assertStamp,
  buildHabitCheckin,
  buildHabitCheckins,
  buildHabitCreate,
  buildHabitGet,
  buildHabitList,
  buildHabitSections,
  buildHabitUpdate,
} from '../../src/domains/habit';
import {
  buildFocusCreate,
  buildFocusDelete,
  buildFocusGet,
  buildFocusList,
  buildFocusUpdate,
  parseFocusType,
} from '../../src/domains/focus';
import { buildCalendarAccountList, buildCalendarEventQuery } from '../../src/domains/calendar';
import { buildCountdownList } from '../../src/domains/countdown';
import { buildPreferenceGet } from '../../src/domains/preference';

describe('habit builders', () => {
  it('builds every official habit endpoint', () => {
    expect(buildHabitGet('h1')).toEqual({ method: 'GET', path: '/habit/h1' });
    expect(buildHabitList()).toEqual({ method: 'GET', path: '/habit' });
    expect(buildHabitSections()).toEqual({ method: 'GET', path: '/habit/sections' });
    expect(buildHabitCreate({ name: 'Read' })).toEqual({
      method: 'POST',
      path: '/habit',
      body: { name: 'Read' },
    });
    expect(buildHabitUpdate('h1', { name: 'Read' })).toEqual({
      method: 'POST',
      path: '/habit/h1',
      body: { name: 'Read' },
    });
    expect(buildHabitCheckin('h1', { stamp: 20260407 })).toEqual({
      method: 'POST',
      path: '/habit/h1/checkin',
      body: { stamp: 20260407 },
    });
    expect(buildHabitCheckins(['h1', 'h2'], 20260101, 20260131)).toEqual({
      method: 'GET',
      path: '/habit/checkins',
      query: { habitIds: 'h1,h2', from: 20260101, to: 20260201 },
    });
  });

  it('validates the checkin stamp', () => {
    expect(assertStamp('20260407')).toBe(20260407);
    expect(() => assertStamp('2026-04-07')).toThrowError(/YYYYMMDD/);
  });
});

describe('focus builders', () => {
  it('builds every official focus endpoint', () => {
    expect(buildFocusGet('f1', 0)).toEqual({
      method: 'GET',
      path: '/focus/f1',
      query: { type: 0 },
    });
    expect(buildFocusList('2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 0)).toEqual({
      method: 'GET',
      path: '/focus',
      query: { from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z', type: 0 },
    });
    expect(buildFocusCreate({ type: 0, startTime: 'a', endTime: 'b' })).toEqual({
      method: 'POST',
      path: '/focus',
      body: { type: 0, startTime: 'a', endTime: 'b' },
    });
    expect(buildFocusUpdate('f1', { type: 0 })).toEqual({
      method: 'POST',
      path: '/focus/f1',
      body: { type: 0 },
    });
    expect(buildFocusDelete('f1', 1)).toEqual({
      method: 'DELETE',
      path: '/focus/f1',
      query: { type: 1 },
    });
  });

  it('rejects ranges over 30 days and maps type names', () => {
    expect(parseFocusType('pomodoro')).toBe(0);
    expect(parseFocusType('timing')).toBe(1);
    expect(() => buildFocusList('2026-01-01', '2026-03-01', 0)).toThrowError(/30 days/);
  });
});

describe('calendar, countdown and preference builders', () => {
  it('builds the read endpoints', () => {
    expect(buildCalendarAccountList()).toEqual({ method: 'GET', path: '/calendar/account' });
    expect(buildCalendarEventQuery({ begin: '2026-01-01', accountId: 'a1' })).toEqual({
      method: 'POST',
      path: '/calendar/event/query',
      body: { begin: '2026-01-01', accountId: 'a1' },
    });
    expect(buildCountdownList()).toEqual({ method: 'GET', path: '/countdown' });
    expect(buildPreferenceGet()).toEqual({ method: 'POST', path: '/preference' });
  });
});
