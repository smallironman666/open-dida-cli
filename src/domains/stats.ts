import type { RequestSpec } from '../http/types.js';

export function buildStatsGeneral(): RequestSpec {
  return { method: 'GET', path: '/statistics/general' };
}
