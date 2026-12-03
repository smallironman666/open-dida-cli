import { describe, expect, it } from 'vitest';
import { buildSmartListSync, buildSmartListWrite } from '../../src/domains/smart-list';
import { buildClosedList } from '../../src/domains/closed';
import { buildStatsGeneral } from '../../src/domains/stats';
import { buildSettingsGet } from '../../src/domains/settings';

describe('private smart list', () => {
  it('reads the web snapshot and writes through batch/filter', () => {
    expect(buildSmartListSync()).toEqual({ method: 'GET', path: '/batch/check/0' });
    expect(buildSmartListWrite({ name: 'Today', rule: '{"type":"today"}' })).toEqual({
      method: 'POST',
      path: '/batch/filter',
      body: { name: 'Today', rule: '{"type":"today"}' },
    });
  });

  it('requires a JSON-string rule', () => {
    expect(() => buildSmartListWrite({ rule: 'not-json' })).toThrowError(/valid JSON/);
    expect(() => buildSmartListWrite({ rule: 1 as unknown as string })).toThrowError(/JSON string/);
  });
});

describe('closed, stats and settings', () => {
  it('converts the closed range to Beijing wall-clock time without a status filter', () => {
    expect(
      buildClosedList(['p1'], '2026-01-01T00:00:00Z', '2026-01-31T16:00:00Z'),
    ).toEqual({
      method: 'GET',
      path: '/project/p1/closed',
      query: { from: '2026-01-01 08:00:00', to: '2026-02-01 00:00:00' },
    });
    expect(() => buildClosedList(['p1'], '2026-01-01', '2026-01-31T00:00:00Z'))
      .toThrowError(/full date-time/);
  });

  it('builds read-only stats and settings requests', () => {
    expect(buildStatsGeneral()).toEqual({ method: 'GET', path: '/statistics/general' });
    expect(buildSettingsGet()).toEqual({
      method: 'GET',
      path: '/user/preferences/settings',
      query: { includeWeb: true },
    });
  });
});
