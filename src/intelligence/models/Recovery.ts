export interface RecoveryPolicy {
  id: string;
  name: string;
  trigger: FailureTrigger;
  conditions: (failure: FailureContext, memory: SessionMemory) => boolean;
  steps: RecoveryStep[];
  maxAttempts: number;
  cooldownMs: number;
  priority: number;
}

export interface FailureTrigger {
  type: 'element_not_found' | 'modal_disappeared' | 'navigation_failed' | 
        'session_expired' | 'unexpected_state' | 'verification_failed' | 
        'validation_error' | 'action_timeout' | 'blocked_by_overlay';
  intent?: string;
  state?: PageState;
}

export interface FailureContext {
  trigger: FailureTrigger;
  intent: string;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify' | 'wait' | 'navigate';
  snapshotId: string;
  error: string;
  timestamp: number;
  attemptNumber: number;
  memory: SessionMemory;
  lastAction: ActionRecord | null;
}

export interface RecoveryStep {
  action: 'retry' | 'rebuild_snapshot' | 'navigate_back' | 'reopen_modal' | 
          'relogin' | 'search_alternative' | 'wait' | 'scroll' | 
          'dismiss_overlay' | 'refresh_page' | 'switch_strategy';
  params?: Record<string, unknown>;
  timeoutMs?: number;
  condition?: (memory: SessionMemory, snapshot: PageSnapshot) => boolean;
}

export interface RecoveryResult {
  success: boolean;
  policyId: string;
  executedSteps: RecoveryStep[];
  finalState: PageState;
  newSnapshotId?: string;
  error?: string;
  attemptsUsed: number;
  durationMs: number;
}

export interface RecoveryPolicyConfig {
  id: string;
  name: string;
  trigger: FailureTrigger;
  conditions: string;
  steps: RecoveryStepConfig[];
  maxAttempts: number;
  cooldownMs: number;
  priority: number;
}

export interface RecoveryStepConfig {
  action: RecoveryStep['action'];
  params?: Record<string, unknown>;
  timeoutMs?: number;
  condition?: string;
}

import type { PageState } from './State';
import type { SessionMemory, ActionRecord } from './Memory';
import type { PageSnapshot } from './Snapshot';