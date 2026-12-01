import type { RequestSpec } from '../http/types.js';

export function buildPreferenceGet(): RequestSpec {
  return { method: 'POST', path: '/preference' };
}
