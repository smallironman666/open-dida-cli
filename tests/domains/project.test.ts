import { describe, expect, it } from 'vitest';
import { buildProjectData, buildProjectGet } from '../../src/domains/project';
import {
  buildProjectData as buildProjectDataFromInbox,
  buildProjectGet as buildProjectGetFromInbox,
} from '../../src/domains/inbox';

describe('project domain', () => {
  it('builds the project read specs', () => {
    expect(buildProjectGet('p1')).toEqual({ method: 'GET', path: '/project/p1' });
    expect(buildProjectData('p1')).toEqual({ method: 'GET', path: '/project/p1/data' });
  });

  it('keeps the inbox module exports bound to the project builders', () => {
    expect(buildProjectGetFromInbox).toBe(buildProjectGet);
    expect(buildProjectDataFromInbox).toBe(buildProjectData);
  });
});
