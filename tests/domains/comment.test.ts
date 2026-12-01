import { describe, expect, it } from 'vitest';
import {
  buildCommentAdd,
  buildCommentDelete,
  buildCommentList,
  buildCommentUpdate,
} from '../../src/domains/comment';

describe('comment builders', () => {
  it('builds list, add and delete official endpoints', () => {
    expect(buildCommentList('p1', 't1')).toEqual({
      method: 'GET',
      path: '/project/p1/task/t1/comments',
    });
    expect(buildCommentAdd('p1', 't1', 'hello')).toEqual({
      method: 'POST',
      path: '/project/p1/task/t1/comment',
      body: { title: 'hello' },
    });
    expect(buildCommentDelete('p1', 't1', 'c1')).toEqual({
      method: 'DELETE',
      path: '/project/p1/task/t1/comment/c1',
    });
  });

  it('builds the private update request', () => {
    expect(buildCommentUpdate('p1', 't1', 'c1', 'new')).toEqual({
      method: 'PUT',
      path: '/project/p1/task/t1/comment/c1',
      body: { id: 'c1', title: 'new' },
    });
  });

  it('rejects empty content', () => {
    expect(() => buildCommentAdd('p1', 't1', '  ')).toThrowError(/empty/);
    expect(() => buildCommentUpdate('p1', 't1', 'c1', '')).toThrowError(/empty/);
  });
});
