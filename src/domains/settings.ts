import type { RequestSpec } from '../http/types.js';

export function buildSettingsGet(): RequestSpec {
  return {
    method: 'GET',
    path: '/user/preferences/settings',
    query: { includeWeb: true },
  };
}
