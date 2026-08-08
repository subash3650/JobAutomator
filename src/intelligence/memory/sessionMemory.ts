import { PageState } from '../models/State';
import type { SessionMemory, ActionRecord, StateRecord, DecisionRecord, KnownElement, JobContext, SessionMemorySnapshot } from '../models/Memory';
import type { ScoredCandidate } from '../models/Candidate';
import { logger } from '../utils/logging';

export interface MemoryOptions {
  sessionId?: string;
  platform?: string;
  maxActions?: number;
  maxStates?: number;
  maxDecisions?: number;
}

export class SessionMemoryManager {
  private memory: SessionMemory;
  private maxActions: number;
  private maxStates: number;
  private maxDecisions: number;
  private actionCounter = 0;
  private stateCounter = 0;
  private decisionCounter = 0;

  constructor(options: MemoryOptions = {}) {
    this.maxActions = options.maxActions || 100;
    this.maxStates = options.maxStates || 50;
    this.maxDecisions = options.maxDecisions || 100;

    this.memory = {
      sessionId: options.sessionId || this.generateSessionId(),
      platform: options.platform || 'unknown',
      startedAt: Date.now(),
      currentGoal: null,
      actionHistory: [],
      stateHistory: [],
      decisions: [],
      knownElements: new Map(),
      failedIntents: new Map(),
      jobContext: null,
      currentSnapshotId: null
    };
  }

  get session(): SessionMemory {
    return this.memory;
  }

  recordAction(action: Omit<ActionRecord, 'id' | 'timestamp'>): ActionRecord {
    const record: ActionRecord = {
      ...action,
      id: `action_${++this.actionCounter}`,
      timestamp: Date.now()
    };

    this.memory.actionHistory.push(record);
    if (this.memory.actionHistory.length > this.maxActions) {
      this.memory.actionHistory.shift();
    }

    this.updateKnownElements(action.target, action.result);

    logger.debug(`Recorded action: ${action.action} -> ${action.intent} (${action.result})`);

    return record;
  }

  recordState(state: PageState, trigger: string, url: string, confidence: number): StateRecord {
    const record: StateRecord = {
      id: `state_${++this.stateCounter}`,
      timestamp: Date.now(),
      state,
      trigger,
      url,
      confidence
    };

    this.memory.stateHistory.push(record);
    if (this.memory.stateHistory.length > this.maxStates) {
      this.memory.stateHistory.shift();
    }

    return record;
  }

  recordDecision(
    intent: string,
    candidates: ScoredCandidate[],
    winner: ScoredCandidate | null,
    confidence: number,
    reasoning: string,
    executionTimeMs: number,
    snapshotId: string
  ): DecisionRecord {
    const record: DecisionRecord = {
      id: `decision_${++this.decisionCounter}`,
      timestamp: Date.now(),
      intent,
      candidates,
      winner,
      confidence,
      reasoning,
      executionTimeMs,
      snapshotId
    };

    this.memory.decisions.push(record);
    if (this.memory.decisions.length > this.maxDecisions) {
      this.memory.decisions.shift();
    }

    return record;
  }

  getKnownElement(intent: string): KnownElement | null {
    const candidates: KnownElement[] = [];
    for (const element of this.memory.knownElements.values()) {
      if (element.intent === intent) candidates.push(element);
    }

    if (candidates.length === 0) return null;

    return candidates.sort((a, b) => b.successCount - a.successCount)[0] || null;
  }

  updateKnownElement(selector: string, intent: string, score: number): void {
    const key = `${intent}:${selector}`;
    const existing = this.memory.knownElements.get(key);

    if (existing) {
      existing.score = score;
      existing.lastSeen = Date.now();
    } else {
      this.memory.knownElements.set(key, {
        elementId: `known_${key}`,
        intent,
        selector,
        score,
        successCount: 0,
        failureCount: 0,
        lastSeen: Date.now(),
        platforms: [this.memory.platform],
        states: [this.getCurrentState()]
      });
    }
  }

  recordElementSuccess(selector: string, intent: string): void {
    const key = `${intent}:${selector}`;
    const existing = this.memory.knownElements.get(key);
    if (existing) {
      existing.successCount++;
      existing.lastSeen = Date.now();
    } else {
      this.updateKnownElement(selector, intent, 0.5);
      const updated = this.memory.knownElements.get(key);
      if (updated) updated.successCount = 1;
    }
  }

  recordElementFailure(selector: string, intent: string): void {
    const key = `${intent}:${selector}`;
    const existing = this.memory.knownElements.get(key);
    if (existing) {
      existing.failureCount++;
      existing.lastSeen = Date.now();
    } else {
      this.updateKnownElement(selector, intent, 0.5);
      const updated = this.memory.knownElements.get(key);
      if (updated) updated.failureCount = 1;
    }
  }

  recordFailedIntent(intent: string): void {
    this.memory.failedIntents.set(intent, (this.memory.failedIntents.get(intent) || 0) + 1);
  }

  getFailedIntentCount(intent: string): number {
    return this.memory.failedIntents.get(intent) || 0;
  }

  setJobContext(job: JobContext): void {
    this.memory.jobContext = job;
  }

  getJobContext(): JobContext | null {
    return this.memory.jobContext;
  }

  setSnapshotId(snapshotId: string): void {
    this.memory.currentSnapshotId = snapshotId;
  }

  getCurrentState(): PageState {
    const last = this.memory.stateHistory[this.memory.stateHistory.length - 1];
    return last ? last.state : PageState.UNKNOWN;
  }

  getLastState(): StateRecord | null {
    return this.memory.stateHistory[this.memory.stateHistory.length - 1] || null;
  }

  getLastAction(): ActionRecord | null {
    return this.memory.actionHistory[this.memory.actionHistory.length - 1] || null;
  }

  getLastDecision(): DecisionRecord | null {
    return this.memory.decisions[this.memory.decisions.length - 1] || null;
  }

  getRecentActions(count = 5): ActionRecord[] {
    return this.memory.actionHistory.slice(-count);
  }

  getHistoryContext(): string {
    const lastAction = this.getLastAction();
    const lastState = this.getLastState();
    const lastDecision = this.getLastDecision();

    const parts: string[] = [];
    if (lastAction) parts.push(`Last action: ${lastAction.action}(${lastAction.intent}) -> ${lastAction.result}`);
    if (lastState) parts.push(`State: ${lastState.state} via ${lastState.trigger}`);
    if (lastDecision) parts.push(`Decision: ${lastDecision.intent} confidence=${lastDecision.confidence.toFixed(2)}`);

    return parts.join('; ');
  }

  toSnapshot(): SessionMemorySnapshot {
    return {
      sessionId: this.memory.sessionId,
      platform: this.memory.platform,
      startedAt: this.memory.startedAt,
      actionHistory: [...this.memory.actionHistory],
      stateHistory: [...this.memory.stateHistory],
      decisions: [...this.memory.decisions],
      knownElements: Array.from(this.memory.knownElements.values()),
      failedIntents: Array.from(this.memory.failedIntents.entries()),
      jobContext: this.memory.jobContext
    };
  }

  reset(): void {
    this.memory.actionHistory = [];
    this.memory.stateHistory = [];
    this.memory.decisions = [];
    this.memory.knownElements.clear();
    this.memory.failedIntents.clear();
    this.memory.jobContext = null;
    this.memory.currentSnapshotId = null;
  }

  private updateKnownElements(target: ScoredCandidate | null, result: ActionRecord['result']): void {
    if (!target) return;

    if (result === 'success') {
      this.recordElementSuccess(target.selector, target.intent);
    } else if (result === 'failure') {
      this.recordElementFailure(target.selector, target.intent);
    }
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function createMemoryManager(options?: MemoryOptions): SessionMemoryManager {
  return new SessionMemoryManager(options);
}