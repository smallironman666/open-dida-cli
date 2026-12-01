import type { RequestSpec } from '../http/types.js';

export function buildCountdownList(): RequestSpec {
  return { method: 'GET', path: '/countdown' };
}
