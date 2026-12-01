import { describe, expect, it } from 'vitest';
import {
  buildColumnCreate,
  buildColumnList,
  buildColumnUpdate,
  buildProjectGroupCreate,
  buildProjectGroupDelete,
  buildProjectGroupList,
  buildProjectGroupUpdate,
  buildProjectInAll,
} from '../../src/domains/project';

describe('project structure builders', () => {
  it('builds group endpoints', () => {
    expect(buildProjectGroupList()).toEqual({ method: 'GET', path: '/project/group' });
    expect(buildProjectGroupCreate({ name: 'G' })).toEqual({
      method: 'POST',
      path: '/project/group',
      body: { name: 'G' },
    });
    expect(buildProjectGroupUpdate('g1', { name: 'G2' })).toEqual({
      method: 'POST',
      path: '/project/group/g1',
      body: { name: 'G2' },
    });
    expect(buildProjectGroupDelete('g1')).toEqual({
      method: 'DELETE',
      path: '/project/group/g1',
    });
  });

  it('builds column endpoints', () => {
    expect(buildColumnList('p1')).toEqual({ method: 'GET', path: '/project/p1/column' });
    expect(buildColumnCreate('p1', { name: 'Todo' })).toEqual({
      method: 'POST',
      path: '/project/p1/column',
      body: { name: 'Todo' },
    });
    expect(buildColumnUpdate('p1', 'c1', { name: 'Done' })).toEqual({
      method: 'POST',
      path: '/project/p1/column/c1',
      body: { name: 'Done' },
    });
  });

  it('sends the full project profile when toggling inAll', () => {
    const profile = { id: 'p1', name: 'One', color: '#F18181', sortOrder: 3 };
    expect(buildProjectInAll('p1', false, profile)).toEqual({
      method: 'POST',
      path: '/batch/project',
      body: { id: 'p1', name: 'One', color: '#F18181', sortOrder: 3, inAll: false },
    });
  });
});
