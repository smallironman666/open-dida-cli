import { describe, expect, it } from 'vitest';
import { buildTrashList } from '../../src/domains/trash';
import { buildTaskDelete } from '../../src/domains/task';

describe('trash and delete builders', () => {
  it('builds the trash page request with an optional cursor', () => {
    expect(buildTrashList()).toEqual({ method: 'GET', path: '/project/all/trash/page' });
    expect(buildTrashList('c1')).toEqual({
      method: 'GET',
      path: '/project/all/trash/page',
      query: { from: 'c1' },
    });
  });

  it('builds the official task delete request', () => {
    expect(buildTaskDelete('p1', 't1')).toEqual({
      method: 'DELETE',
      path: '/project/p1/task/t1',
    });
  });
});
