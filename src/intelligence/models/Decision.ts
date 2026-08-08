export interface ActionDecision {
  intent: string;
  winner: ScoredCandidate | null;
  candidates: ScoredCandidate[];
  confidence: number;
  reasoning: string;
  executionTimeMs: number;
  snapshotId: string;
  timestamp: number;
  alternatives: ScoredCandidate[];
  requiresVerification: boolean;
  verificationIntent?: string;
  pageState?: PageState;
}

export interface IntentResult {
  element: HTMLElement | null;
  intent: string;
  confidence: number;
  reasoning: string[];
  usedKnowledge: string[];
  fallback: boolean;
  executionTimeMs: number;
  candidates: ScoredCandidate[];
  snapshotId: string;
  timestamp: number;
}

export interface ActionResult {
  success: boolean;
  intent: string;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify' | 'wait' | 'navigate';
  target: ScoredCandidate | null;
  durationMs: number;
  error?: string;
  newSnapshotId?: string;
  stateChanged: boolean;
  previousState: PageState;
  newState: PageState | null;
  verificationResult?: VerificationResult;
}

export interface VerificationResult {
  passed: boolean;
  intent: string;
  expectedState: PageState;
  actualState: PageState;
  reason: string;
  durationMs: number;
}

export interface FindOptions {
  timeoutMs?: number;
  requireVisible?: boolean;
  requireEnabled?: boolean;
  minConfidence?: number;
  maxCandidates?: number;
  useCache?: boolean;
}

export interface ClickOptions extends FindOptions {
  waitForNavigation?: boolean;
  waitForState?: PageState;
  navigationTimeoutMs?: number;
}

export interface FillOptions extends FindOptions {
  value: string;
  verify?: boolean;
  clearFirst?: boolean;
}

export interface SelectOptions extends FindOptions {
  option: string;
  verify?: boolean;
}

export interface UploadOptions extends FindOptions {
  file: File;
  verify?: boolean;
}

export interface VerifyOptions extends FindOptions {
  expectedState?: PageState;
  timeoutMs?: number;
}

import type { PageState } from './State';
import type { ScoredCandidate } from './Candidate';
import type { ElementSnapshot } from './Snapshot';