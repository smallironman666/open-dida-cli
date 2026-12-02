import { HttpError } from '../http/types.js';

export interface BatchResult<T = unknown> {
  index: number;
  ok: boolean;
  data?: T;
  error?: string;
}

export interface BatchOptions {
  limit?: number;
  concurrency?: number;
  /** Delay between item starts; defaults to 300ms. */
  intervalMs?: number;
}

const DEFAULT_LIMIT = 50;

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

/**
 * Runs one item at a time by default. A failed item never stops the rest, and
 * results stay in input order regardless of concurrency.
 */
export async function runBatch<T, R>(
  items: readonly T[],
  fn: (item: T, index: number) => Promise<R>,
  options: BatchOptions = {},
): Promise<Array<BatchResult<R>>> {
  const limit = options.limit ?? DEFAULT_LIMIT;
  if (items.length > limit) {
    throw new HttpError('USAGE', `batch size ${items.length} exceeds the limit of ${limit}`);
  }

  const concurrency = options.concurrency ?? 1;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new HttpError('USAGE', 'concurrency must be a positive integer');
  }
  const intervalMs = options.intervalMs ?? 300;
  const results: Array<BatchResult<R>> = new Array(items.length);

  for (let offset = 0; offset < items.length; offset += concurrency) {
    const chunk = items.slice(offset, offset + concurrency);
    await Promise.all(
      chunk.map(async (item, chunkIndex) => {
        const index = offset + chunkIndex;
        if (index > 0) {
          await delay(intervalMs);
        }
        try {
          results[index] = { index, ok: true, data: await fn(item, index) };
        } catch (error) {
          results[index] = {
            index,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
  }

  return results;
}
