import { describe, expect, it } from 'vitest';
import {
  buildTagCreate,
  buildTagDelete,
  buildTagMerge,
  buildTagRename,
  tagDeleteWarning,
  validateTagName,
} from '../../src/domains/tag';

describe('tag validation', () => {
  it.each(['bad name', 'bad#name', 'bad/name', 'bad|name'])(
    'rejects an invalid tag name: %s',
    (name) => {
      expect(() => validateTagName(name)).toThrowError(/tag name/);
    },
  );
});

describe('tag builders', () => {
  it('lowercases name and preserves label case', () => {
    expect(buildTagCreate({ name: 'Work', label: 'Work' })).toEqual({
      method: 'POST',
      path: '/tag',
      body: { name: 'work', label: 'Work' },
    });
  });

  it('rejects a label whose lowercase differs from name', () => {
    expect(() => buildTagCreate({ name: 'work', label: 'Home' })).toThrowError(/label/);
  });

  it('builds rename and delete with scope', () => {
    expect(buildTagRename('old', 'new', 1)).toEqual({
      method: 'PUT',
      path: '/tag/rename',
      query: { scope: 1 },
      body: { name: 'old', newName: 'new' },
    });
    expect(buildTagDelete('old', 0)).toEqual({
      method: 'DELETE',
      path: '/tag/delete',
      query: { scope: 0 },
      body: { name: 'old' },
    });
  });

  it('builds the private merge request', () => {
    expect(buildTagMerge('a', 'b')).toEqual({
      method: 'PUT',
      path: '/tag/merge',
      body: { from: 'a', to: 'b' },
    });
  });
});

describe('tag delete warnings', () => {
  it('explains scope 0 as a library-wide delete', () => {
    expect(tagDeleteWarning('work', 0)).toContain('标签库删除');
    expect(tagDeleteWarning('work', 0)).toContain('全部可访问任务');
  });

  it('explains scope 1 as keeping the record and clearing non-shared links', () => {
    expect(tagDeleteWarning('work', 1)).toContain('保留标签记录');
    expect(tagDeleteWarning('work', 1)).toContain('非共享');
  });
});
