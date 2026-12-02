import { describe, expect, it } from 'vitest';
import { runBatch } from '../../src/domains/batch';

describe('runBatch', () => {
  it('rejects more items than the limit', async () => {
    await expect(runBatch([1, 2, 3], async (item) => item, { limit: 2 })).rejects.toMatchObject({
      code: 'USAGE',
    });
  });

  it('keeps running after a failure and preserves input order', async () => {
    const results = await runBatch(
      ['a', 'b', 'c'],
      async (item) => {
        if (item === 'b') {
          throw new Error('boom');
        }
        return item;
      },
      { intervalMs: 0 },
    );

    expect(results).toEqual([
      { index: 0, ok: true, data: 'a' },
      { index: 1, ok: false, error: 'boom' },
      { index: 2, ok: true, data: 'c' },
    ]);
  });

  it('runs sequentially by default', async () => {
    const events: string[] = [];
    await runBatch(
      [1, 2],
      async (item) => {
        events.push(`start-${item}`);
        await Promise.resolve();
        events.push(`end-${item}`);
        return item;
      },
      { intervalMs: 0 },
    );
    expect(events).toEqual(['start-1', 'end-1', 'start-2', 'end-2']);
  });

  it('rejects a non-integer concurrency instead of returning empty slots', async () => {
    await expect(
      runBatch([1, 2], async (item) => item, { concurrency: Number('abc') }),
    ).rejects.toThrow(/concurrency/);
    await expect(
      runBatch([1, 2], async (item) => item, { concurrency: 0 }),
    ).rejects.toThrow(/concurrency/);
  });
});
