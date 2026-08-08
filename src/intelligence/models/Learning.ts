export interface LearningRecord {
  id: string;
  platform: string;
  state: PageState;
  intent: string;
  candidate: ScoredCandidate;
  score: number;
  reason: string;
  timestamp: number;
  success: boolean;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify';
  durationMs: number;
  context: LearningContext;
}

export interface LearningContext {
  url: string;
  pageTitle: string;
  pageState: PageState;
  stepNumber: number;
  previousIntents: string[];
  memorySnapshot: SessionMemorySnapshot;
}

export interface SessionMemorySnapshot {
  actionHistoryLength: number;
  knownElementsCount: number;
  failedIntentsCount: number;
  currentGoal: string | null;
}

export interface LearningBoost {
  elementSignature: string;
  intent: string;
  boost: number;
  successCount: number;
  failureCount: number;
  lastUpdated: number;
  platforms: string[];
  states: PageState[];
}

export interface LearningStore {
  records: LearningRecord[];
  boosts: Map<string, LearningBoost>;
  maxRecords: number;
  persistToStorage: boolean;
}

export interface ScorerConfig {
  historyWeight: number;
  maxBoost: number;
  decayFactor: number;
  minSuccessForBoost: number;
}

import type { PageState } from './State';
import type { ScoredCandidate } from './Candidate';
import type { SessionMemory } from './Memory';