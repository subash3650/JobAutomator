import { createId } from '@/src/core/tracker';
import type { ApplyType, QueueItem, QueueItemInput, QueueStats } from '@/src/shared/types';
import type { KVStore } from './types';

const QUEUE_KEY = 'agent.queue';

function identity(input: { jobId: string; url: string }): string {
  return input.jobId || input.url;
}

function now(): number {
  return Date.now();
}

export class QueueManager {
  private readonly store: KVStore;
  private readonly key: string;

  constructor(store: KVStore, key = QUEUE_KEY) {
    this.store = store;
    this.key = key;
  }

  private async read(): Promise<QueueItem[]> {
    const raw = await this.store.get<QueueItem[]>(this.key);
    return Array.isArray(raw) ? raw : [];
  }

  private async write(items: QueueItem[]): Promise<void> {
    await this.store.set(this.key, items);
  }

  async enqueue(inputs: QueueItemInput[]): Promise<{ added: number; duplicates: number }> {
    const items = await this.read();
    const timestamp = now();
    let added = 0;
    let duplicates = 0;
    for (const input of inputs) {
      const id = identity(input);
      if (!id) continue;
      if (items.some((item) => identity(item) === id)) {
        duplicates += 1;
        continue;
      }
      items.push({
        id: createId(),
        jobId: input.jobId,
        title: input.title,
        company: input.company,
        location: input.location,
        url: input.url,
        collectedFromUrl: input.collectedFromUrl,
        externalApplyUrl: input.externalApplyUrl,
        easyApply: input.easyApply ?? false,
        applyType: input.applyType,
        status: 'pending',
        attempt: 0,
        maxAttempts: input.maxAttempts ?? 3,
        addedAt: timestamp,
        statusChangedAt: timestamp,
      });
      added += 1;
    }
    await this.write(items);
    return { added, duplicates };
  }

  private candidate(items: QueueItem[]): QueueItem | null {
    const candidates = items
      .filter((item) => item.status === 'pending' || item.status === 'retry')
      .sort((a, b) => a.statusChangedAt - b.statusChangedAt || a.addedAt - b.addedAt);
    return candidates[0] ?? null;
  }

  async claimNext(): Promise<QueueItem | null> {
    const items = await this.read();
    const next = this.candidate(items);
    if (!next) return null;
    next.status = 'running';
    next.statusChangedAt = now();
    await this.write(items);
    return next;
  }

  async complete(id: string): Promise<void> {
    await this.update(id, (item) => {
      item.status = 'completed';
      item.statusChangedAt = now();
    });
  }

  async skip(id: string, reason?: string): Promise<void> {
    await this.update(id, (item) => {
      item.status = 'skipped';
      item.statusChangedAt = now();
      if (reason) item.error = reason;
    });
  }

  async pauseManual(id: string, reason?: string): Promise<void> {
    await this.update(id, (item) => {
      item.status = 'paused_manual';
      item.statusChangedAt = now();
      if (reason) item.error = reason;
    });
  }

  async unpauseManual(id: string): Promise<void> {
    await this.update(id, (item) => {
      item.status = 'running';
      item.statusChangedAt = now();
      item.error = undefined;
    });
  }

  async fail(id: string, error?: string): Promise<void> {
    await this.update(id, (item) => {
      item.status = 'failed';
      item.statusChangedAt = now();
      if (error) item.error = error;
    });
  }

  async setApplyType(id: string, applyType: ApplyType): Promise<void> {
    await this.update(id, (item) => {
      item.applyType = applyType;
    });
  }

  async retry(id: string): Promise<boolean> {
    let retryable = true;
    await this.update(id, (item) => {
      item.attempt += 1;
      item.statusChangedAt = now();
      if (item.attempt >= item.maxAttempts) {
        item.status = 'failed';
        retryable = false;
      } else {
        item.status = 'retry';
      }
    });
    return retryable;
  }

  private async update(id: string, fn: (item: QueueItem) => void): Promise<void> {
    const items = await this.read();
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;
    fn(item);
    await this.write(items);
  }

  async requeueRunningOnRecovery(): Promise<number> {
    const items = await this.read();
    let count = 0;
    for (const item of items) {
      if (item.status === 'running' || item.status === 'paused_manual') {
        item.status = 'pending';
        item.statusChangedAt = now();
        count += 1;
      }
    }
    if (count > 0) await this.write(items);
    return count;
  }

  async stats(): Promise<QueueStats> {
    const items = await this.read();
    const stats: QueueStats = { pending: 0, running: 0, completed: 0, skipped: 0, failed: 0, retry: 0, paused_manual: 0, total: items.length };
    for (const item of items) {
      switch (item.status) {
        case 'pending':
          stats.pending += 1;
          break;
        case 'running':
          stats.running += 1;
          break;
        case 'paused_manual':
          stats.paused_manual += 1;
          break;
        case 'completed':
          stats.completed += 1;
          break;
        case 'skipped':
          stats.skipped += 1;
          break;
        case 'failed':
          stats.failed += 1;
          break;
        case 'retry':
          stats.retry += 1;
          break;
      }
    }
    return stats;
  }

  async resumeableState(): Promise<QueueItem | null> {
    const items = await this.read();
    return items.find((item) => item.status === 'running') ?? this.candidate(items) ?? null;
  }

  async all(): Promise<QueueItem[]> {
    return this.read();
  }

  async clear(): Promise<void> {
    await this.write([]);
  }
}
