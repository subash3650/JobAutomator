export interface SessionMemory {
  sessionId: string;
  platform: string;
  startedAt: number;
  currentGoal: GoalContext | null;
  actionHistory: ActionRecord[];
  stateHistory: StateRecord[];
  decisions: DecisionRecord[];
  knownElements: Map<string, KnownElement>;
  failedIntents: Map<string, number>;
  jobContext: JobContext | null;
  currentSnapshotId: string | null;
}

export interface ActionRecord {
  id: string;
  timestamp: number;
  intent: string;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify' | 'wait' | 'navigate';
  target: ScoredCandidate | null;
  result: 'success' | 'failure' | 'partial';
  durationMs: number;
  error?: string;
  snapshotId: string;
  stateBefore: PageState;
  stateAfter: PageState | null;
}

export interface StateRecord {
  id: string;
  timestamp: number;
  state: PageState;
  trigger: string;
  url: string;
  confidence: number;
}

export interface DecisionRecord {
  id: string;
  timestamp: number;
  intent: string;
  candidates: ScoredCandidate[];
  winner: ScoredCandidate | null;
  confidence: number;
  reasoning: string;
  executionTimeMs: number;
  snapshotId: string;
}

export interface KnownElement {
  elementId: string;
  intent: string;
  selector: string;
  score: number;
  successCount: number;
  failureCount: number;
  lastSeen: number;
  platforms: string[];
  states: PageState[];
}

export interface JobContext {
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
  jobId: string;
  easyApply: boolean;
  externalUrl?: string;
}

export interface SessionMemorySnapshot {
  sessionId: string;
  platform: string;
  startedAt: number;
  actionHistory: ActionRecord[];
  stateHistory: StateRecord[];
  decisions: DecisionRecord[];
  knownElements: KnownElement[];
  failedIntents: [string, number][];
  jobContext: JobContext | null;
}

import { Goal } from './Goal';
import type { GoalContext } from './Goal';
import { PageState } from './State';
import type { PageSnapshot } from './Snapshot';
import type { ScoredCandidate } from './Candidate';