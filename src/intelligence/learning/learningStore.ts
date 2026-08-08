import type { LearningRecord, LearningBoost, LearningStore, LearningContext } from '../models/Learning';
import type { PageState } from '../models/State';
import type { ScoredCandidate } from '../models/Candidate';
import type { SessionMemory } from '../models/Memory';
import { STORAGE_KEYS } from '../utils/constants';
import { logger } from '../utils/logging';

export interface LearningStoreOptions {
  maxRecords?: number;
  persistToStorage?: boolean;
  initialRecords?: LearningRecord[];
}

export class LearningStoreManager {
  private store: LearningStore;

  constructor(options: LearningStoreOptions = {}) {
    this.store = {
      records: options.initialRecords || this.loadPersisted() || [],
      boosts: new Map(),
      maxRecords: options.maxRecords || 1000,
      persistToStorage: options.persistToStorage ?? true
    };

    this.rebuildBoostsFromRecords();
  }

  addRecord(record: Omit<LearningRecord, 'id' | 'timestamp'>): LearningRecord {
    const fullRecord: LearningRecord = {
      ...record,
      id: this.generateId(),
      timestamp: Date.now()
    };

    this.store.records.push(fullRecord);

    if (this.store.records.length > this.store.maxRecords) {
      this.store.records.splice(0, this.store.records.length - this.store.maxRecords);
    }

    this.updateBoostFromRecord(fullRecord);

    if (this.store.persistToStorage) {
      this.persist();
    }

    return fullRecord;
  }

  addOutcome(
    platform: string,
    state: PageState,
    intent: string,
    candidate: ScoredCandidate,
    score: number,
    reason: string,
    success: boolean,
    action: LearningRecord['action'],
    durationMs: number,
    memory: SessionMemory,
    context?: Partial<LearningContext>
  ): LearningRecord {
    const learningContext: LearningContext = {
      url: context?.url || (typeof window !== 'undefined' ? window.location.href : ''),
      pageTitle: context?.pageTitle || (typeof document !== 'undefined' ? document.title : ''),
      pageState: state,
      stepNumber: context?.stepNumber || 0,
      previousIntents: context?.previousIntents || memory.actionHistory.slice(-5).map(a => a.intent),
      memorySnapshot: {
        actionHistoryLength: memory.actionHistory.length,
        knownElementsCount: memory.knownElements.size,
        failedIntentsCount: memory.failedIntents.size,
        currentGoal: memory.currentGoal?.goal || null
      }
    };

    return this.addRecord({
      platform,
      state,
      intent,
      candidate,
      score,
      reason,
      success,
      action,
      durationMs,
      context: learningContext
    });
  }

  getBoost(elementSignature: string, intent: string): number {
    const boost = this.store.boosts.get(this.buildBoostKey(elementSignature, intent));
    if (!boost) return 0;

    const total = boost.successCount + boost.failureCount;
    if (total === 0) return 0;

    return (boost.successCount / total) * boost.boost;
  }

  getBoostDetails(elementSignature: string, intent: string): LearningBoost | null {
    return this.store.boosts.get(this.buildBoostKey(elementSignature, intent)) || null;
  }

  getAllBoosts(): LearningBoost[] {
    return Array.from(this.store.boosts.values());
  }

  getRecentRecords(count = 20): LearningRecord[] {
    return this.store.records.slice(-count);
  }

  getRecordsByIntent(intent: string, limit = 50): LearningRecord[] {
    return this.store.records
      .filter(r => r.intent === intent)
      .slice(-limit);
  }

  getSuccessRate(intent: string): number {
    const records = this.store.records.filter(r => r.intent === intent);
    if (records.length === 0) return 0;

    const successes = records.filter(r => r.success).length;
    return successes / records.length;
  }

  getStore(): LearningStore {
    return this.store;
  }

  clear(): void {
    this.store.records = [];
    this.store.boosts.clear();
    if (this.store.persistToStorage) {
      this.persist();
    }
  }

  private updateBoostFromRecord(record: LearningRecord): void {
    const signature = this.buildElementSignature(record.candidate);
    const key = this.buildBoostKey(signature, record.intent);

    const existing = this.store.boosts.get(key);

    if (existing) {
      if (record.success) {
        existing.successCount++;
      } else {
        existing.failureCount++;
      }
      existing.lastUpdated = Date.now();

      if (!existing.platforms.includes(record.platform)) {
        existing.platforms.push(record.platform);
      }
      if (!existing.states.includes(record.state)) {
        existing.states.push(record.state);
      }
    } else {
      const newBoost: LearningBoost = {
        elementSignature: signature,
        intent: record.intent,
        boost: record.success ? 0.3 : 0.1,
        successCount: record.success ? 1 : 0,
        failureCount: record.success ? 0 : 1,
        lastUpdated: Date.now(),
        platforms: [record.platform],
        states: [record.state]
      };
      this.store.boosts.set(key, newBoost);
    }

    this.store.boosts.set(key, this.decayBoost(this.store.boosts.get(key)!));
  }

  private rebuildBoostsFromRecords(): void {
    this.store.boosts.clear();
    for (const record of this.store.records) {
      this.updateBoostFromRecord(record);
    }
  }

  private decayBoost(boost: LearningBoost): LearningBoost {
    const ageMs = Date.now() - boost.lastUpdated;
    const decayFactor = 0.95;
    const decayed = Math.max(boost.boost * Math.pow(decayFactor, ageMs / (24 * 60 * 60 * 1000)), 0.1);
    return { ...boost, boost: decayed };
  }

  private buildElementSignature(candidate: ScoredCandidate): string {
    const parts: string[] = [];

    if (candidate.elementSnapshot?.ariaLabel) {
      parts.push(`aria:${candidate.elementSnapshot.ariaLabel}`);
    }

    if (candidate.elementSnapshot?.text) {
      parts.push(`text:${candidate.elementSnapshot.text.slice(0, 50)}`);
    }

    if (candidate.elementSnapshot?.attributes['class']) {
      parts.push(`class:${candidate.elementSnapshot.attributes['class']}`);
    }

    return parts.join('|') || candidate.selector;
  }

  private buildBoostKey(signature: string, intent: string): string {
    return `${intent}:${signature}`;
  }

  private loadPersisted(): LearningRecord[] | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LEARNING);
      if (!raw) return null;
      return JSON.parse(raw) as LearningRecord[];
    } catch {
      return null;
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEYS.LEARNING, JSON.stringify(this.store.records));
    } catch (error) {
      logger.warn('Failed to persist learning records', { error: (error as Error).message });
    }
  }

  private generateId(): string {
    return `learn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function createLearningStore(options?: LearningStoreOptions): LearningStoreManager {
  return new LearningStoreManager(options);
}