import type { RequestSpec } from '../http/types.js';

/** One page of the web channel trash listing. */
export function buildTrashList(cursor?: string): RequestSpec {
  const spec: RequestSpec = { method: 'GET', path: '/project/all/trash/page' };
  if (cursor !== undefined && cursor.length > 0) {
    spec.query = { from: cursor };
  }
  return spec;
}
