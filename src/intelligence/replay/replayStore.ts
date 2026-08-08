import type { ReplayRecord, ReplaySnapshot, ReplayElement, ReplayAction, ReplayMetadata } from '../models/Replay';
import { PageState } from '../models/State';
import type { PageMetadata, PageSnapshot, ElementSnapshot } from '../models/Snapshot';
import { STORAGE_KEYS } from '../utils/constants';
import { logger } from '../utils/logging';

export interface ReplayStoreOptions {
  maxRecords?: number;
  persistToStorage?: boolean;
}

export class ReplayStore {
  private records: ReplayRecord[] = [];
  private maxRecords: number;
  private persistToStorage: boolean;

  constructor(options: ReplayStoreOptions = {}) {
    this.maxRecords = options.maxRecords || 50;
    this.persistToStorage = options.persistToStorage ?? true;
    this.records = this.loadPersisted() || [];
  }

  saveRecord(record: ReplayRecord): ReplayRecord {
    this.records.push(record);

    if (this.records.length > this.maxRecords) {
      this.records.splice(0, this.records.length - this.maxRecords);
    }

    if (this.persistToStorage) {
      this.persist();
    }

    logger.info(`Replay record saved: ${record.id} (${record.actions.length} actions, success=${record.success})`);

    return record;
  }

  getRecord(id: string): ReplayRecord | null {
    return this.records.find(r => r.id === id) || null;
  }

  getRecords(options: { goal?: string; platform?: string; limit?: number } = {}): ReplayRecord[] {
    let filtered = [...this.records];

    if (options.goal) {
      filtered = filtered.filter(r => r.goal === options.goal);
    }

    if (options.platform) {
      filtered = filtered.filter(r => r.platform === options.platform);
    }

    return filtered.slice(-(options.limit || 20));
  }

  getRecordsForReplay(options: { goal?: string; platform?: string } = {}): ReplayRecord[] {
    return this.getRecords(options).filter(r => r.actions.length > 0);
  }

  deleteRecord(id: string): void {
    this.records = this.records.filter(r => r.id !== id);
    if (this.persistToStorage) {
      this.persist();
    }
  }

  clear(): void {
    this.records = [];
    if (this.persistToStorage) {
      this.persist();
    }
  }

  getStats(): { total: number; successful: number; failed: number; avgDuration: number } {
    if (this.records.length === 0) {
      return { total: 0, successful: 0, failed: 0, avgDuration: 0 };
    }

    const successful = this.records.filter(r => r.success).length;
    const totalDuration = this.records.reduce((sum, r) => sum + r.durationMs, 0);

    return {
      total: this.records.length,
      successful,
      failed: this.records.length - successful,
      avgDuration: totalDuration / this.records.length
    };
  }

  private loadPersisted(): ReplayRecord[] | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.REPLAY);
      if (!raw) return null;
      return JSON.parse(raw) as ReplayRecord[];
    } catch {
      return null;
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEYS.REPLAY, JSON.stringify(this.records));
    } catch (error) {
      logger.warn('Failed to persist replay records', { error: (error as Error).message });
    }
  }
}

export function snapshotToReplay(snapshot: PageSnapshot): ReplaySnapshot {
  return {
    id: snapshot.id,
    timestamp: snapshot.timestamp,
    url: snapshot.url,
    title: snapshot.title,
    visibleText: snapshot.visibleText,
    pageState: snapshot.pageState,
    elements: snapshot.elements.map(elementToReplay),
    metadata: snapshot.metadata
  };
}

export function elementToReplay(element: ElementSnapshot): ReplayElement {
  return {
    id: element.id,
    tagName: element.tagName,
    text: element.text,
    ariaLabel: element.ariaLabel,
    ariaRole: element.ariaRole,
    attributes: element.attributes,
    boundingBox: element.boundingBox
      ? {
          x: element.boundingBox.x,
          y: element.boundingBox.y,
          width: element.boundingBox.width,
          height: element.boundingBox.height
        }
      : null,
    visible: element.visible,
    enabled: element.enabled
  };
}

export function buildReplayMetadata(
  platform: string,
  goal: string,
  actions: ReplayAction[],
  recoveryActions: number
): ReplayMetadata {
  const successful = actions.filter(a => a.result === 'success').length;
  const failed = actions.filter(a => a.result === 'failure').length;

  return {
    userAgent: navigator.userAgent,
    viewport: {
      width: window.innerWidth || 0,
      height: window.innerHeight || 0,
      devicePixelRatio: window.devicePixelRatio || 1
    },
    platform,
    goal,
    totalActions: actions.length,
    successfulActions: successful,
    failedActions: failed,
    recoveryActions
  };
}

export function createReplayStore(options?: ReplayStoreOptions): ReplayStore {
  return new ReplayStore(options);
}