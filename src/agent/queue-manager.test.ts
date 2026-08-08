import { describe, expect, it } from 'vitest';
import { QueueManager } from '@/src/agent/queue-manager';
import type { KVStore } from '@/src/agent/types';
import type { QueueItemInput } from '@/src/shared/types';

function memoryStore(): KVStore {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      map.set(key, value);
    },
  };
}

function input(partial: Partial<QueueItemInput> = {}): QueueItemInput {
  return {
    jobId: 'job-1',
    title: 'Engineer',
    company: 'Acme',
    location: 'Remote',
    url: 'https://linkedin.com/jobs/view/job-1',
    ...partial,
  };
}

describe('QueueManager', () => {
  it('enqueues items and deduplicates by jobId', async () => {
    const queue = new QueueManager(memoryStore());
    const first = await queue.enqueue([input(), input(), input({ jobId: 'job-2' })]);
    expect(first).toEqual({ added: 2, duplicates: 1 });
    expect((await queue.all()).length).toBe(2);
  });

  it('deduplicates by url when jobId is empty', async () => {
    const queue = new QueueManager(memoryStore());
    const first = await queue.enqueue([input({ jobId: '' })]);
    const second = await queue.enqueue([input({ jobId: '', title: 'Duplicate' })]);
    expect(first.added).toBe(1);
    expect(second).toEqual({ added: 0, duplicates: 1 });
  });

  it('claims the oldest pending item and marks it running', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input({ jobId: 'a' }), input({ jobId: 'b' })]);
    const claimed = await queue.claimNext();
    expect(claimed?.jobId).toBe('a');
    expect(claimed?.status).toBe('running');
    expect((await queue.stats()).pending).toBe(1);
    expect((await queue.stats()).running).toBe(1);
    expect(await queue.claimNext()).not.toBeNull();
    expect(await queue.claimNext()).toBeNull();
  });

  it('marks complete, skip and fail with reason', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input()]);
    const item = await queue.claimNext();
    expect(item).not.toBeNull();

    await queue.complete(item!.id);
    expect((await queue.stats()).completed).toBe(1);

    await queue.enqueue([input({ jobId: 's' })]);
    const skipped = await queue.claimNext();
    await queue.skip(skipped!.id, 'not a fit');
    expect((await queue.stats()).skipped).toBe(1);
    const all = await queue.all();
    expect(all.find((i) => i.id === skipped!.id)?.error).toBe('not a fit');

    await queue.enqueue([input({ jobId: 'f' })]);
    const failed = await queue.claimNext();
    await queue.fail(failed!.id, 'boom');
    expect((await queue.stats()).failed).toBe(1);
  });

  it('retries until the attempt cap then fails permanently', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input({ maxAttempts: 3 })]);
    const item = await queue.claimNext();

    expect(await queue.retry(item!.id)).toBe(true);
    expect((await queue.stats()).retry).toBe(1);
    expect((await queue.claimNext())?.id).toBe(item!.id);

    expect(await queue.retry(item!.id)).toBe(true);
    expect(await queue.retry(item!.id)).toBe(false);
    expect((await queue.stats()).failed).toBe(1);
    expect((await queue.stats()).retry).toBe(0);
  });

  it('claimNext picks retry items after backoff', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input({ jobId: 'a' }), input({ jobId: 'b' })]);
    const claimed = await queue.claimNext();
    await queue.retry(claimed!.id);
    const next = await queue.claimNext();
    expect(next?.id).toBe(claimed!.id);
  });

  it('requeues interrupted running items on recovery', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input()]);
    await queue.claimNext();
    const requeued = await queue.requeueRunningOnRecovery();
    expect(requeued).toBe(1);
    expect((await queue.stats()).running).toBe(0);
    expect((await queue.stats()).pending).toBe(1);
  });

  it('survives a simulated restart through the shared store', async () => {
    const store = memoryStore();
    const first = new QueueManager(store);
    await first.enqueue([input()]);
    await first.claimNext();

    const second = new QueueManager(store);
    expect((await second.all()).length).toBe(1);
    expect((await second.stats()).running).toBe(1);

    await second.requeueRunningOnRecovery();
    expect((await first.all())[0]?.status).toBe('pending');
  });

  it('reports resumeable state and stats', async () => {
    const queue = new QueueManager(memoryStore());
    expect(await queue.resumeableState()).toBeNull();
    await queue.enqueue([input({ jobId: 'a' }), input({ jobId: 'b' })]);
    await queue.claimNext();
    const resume = await queue.resumeableState();
    expect(resume?.jobId).toBe('a');
    const stats = await queue.stats();
    expect(stats).toEqual({ pending: 1, running: 1, completed: 0, skipped: 0, failed: 0, retry: 0, paused_manual: 0, total: 2 });
  });

  it('clears the queue', async () => {
    const queue = new QueueManager(memoryStore());
    await queue.enqueue([input()]);
    await queue.clear();
    expect((await queue.all()).length).toBe(0);
    expect((await queue.stats()).total).toBe(0);
  });
});
