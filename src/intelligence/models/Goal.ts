export enum Goal {
  FIND_JOBS = 'find_jobs',
  APPLY_TO_JOB = 'apply_to_job',
  COMPLETE_APPLICATION = 'complete_application',
  UPLOAD_RESUME = 'upload_resume',
  ANSWER_QUESTIONS = 'answer_questions',
  REVIEW_AND_SUBMIT = 'review_and_submit',
  CLOSE_DIALOG = 'close_dialog',
  LOGIN = 'login',
  SEARCH = 'search',
  FILTER = 'filter',
  VIEW_DETAIL = 'view_detail',
}

export enum GoalStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  FAILED = 'failed',
  PAUSED = 'paused',
}

export interface GoalContext {
  goal: Goal;
  status: GoalStatus;
  targetState: PageState | null;
  currentPlan: Plan | null;
  progress: number;
  startedAt: number;
  updatedAt: number;
  metadata: Record<string, unknown>;
}

export interface Plan {
  id: string;
  goal: Goal;
  currentState: PageState;
  targetState: PageState;
  steps: PlanStep[];
  estimatedDuration: number;
  confidence: number;
  createdAt: number;
}

export interface PlanStep {
  id: string;
  intent: string;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify' | 'wait' | 'navigate';
  expectedState: PageState;
  precondition?: (memory: SessionMemory, snapshot: PageSnapshot) => boolean;
  fallback?: PlanStep[];
  params?: Record<string, unknown>;
  description: string;
}

export interface PlanResult {
  success: boolean;
  completedSteps: number;
  failedStep: PlanStep | null;
  error?: string;
  finalState: PageState;
}

import { PageState } from './State';
import type { PageSnapshot } from './Snapshot';
import type { SessionMemory } from './Memory';