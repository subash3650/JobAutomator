import type { SessionMemoryManager } from './sessionMemory';
import type { PageSnapshot } from '../models/Snapshot';
import type { PageState } from '../models/State';
import type { GoalContext, Plan, Goal, GoalStatus } from '../models/Goal';
import { logger } from '../utils/logging';

export interface ContextBuilderResult {
  state: PageState;
  confidence: number;
  goal: GoalContext | null;
  plan: Plan | null;
  stepIndex: number | null;
  stepGoal: Goal | null;
  summary: string;
}

export class ContextBuilder {
  constructor(private memory: SessionMemoryManager) {}

  buildContext(snapshot: PageSnapshot, state: PageState, confidence: number): ContextBuilderResult {
    const goal = this.memory.session.currentGoal;
    const plan = goal?.currentPlan || null;

    let stepIndex: number | null = null;
    let stepGoal: Goal | null = null;

    if (plan) {
      stepIndex = plan.steps.findIndex(step => step.expectedState === state);
      if (stepIndex === -1) stepIndex = 0;
      stepGoal = plan.goal;
    }

    const summary = this.buildSummary(snapshot, state, confidence, goal, stepIndex);

    logger.debug(`Context built: state=${state} goal=${goal?.goal || 'none'} step=${stepIndex}`, {
      summary
    });

    return {
      state,
      confidence,
      goal,
      plan,
      stepIndex,
      stepGoal,
      summary
    };
  }

  private buildSummary(
    snapshot: PageSnapshot,
    state: PageState,
    confidence: number,
    goal: GoalContext | null,
    stepIndex: number | null
  ): string {
    const parts: string[] = [];
    parts.push(`State: ${state} (${confidence.toFixed(2)})`);

    if (goal) {
      const totalSteps = goal.currentPlan?.steps.length || 0;
      parts.push(`Goal: ${goal.goal}${stepIndex !== null ? ` step ${stepIndex + 1}/${totalSteps}` : ''} (${goal.status})`);
    }

    const job = this.memory.getJobContext();
    if (job) {
      parts.push(`Job: ${job.title} @ ${job.company}`);
    }

    const lastAction = this.memory.getLastAction();
    if (lastAction) {
      parts.push(`Last: ${lastAction.intent} -> ${lastAction.result}`);
    }

    return parts.join(' | ');
  }

  buildContextString(snapshot: PageSnapshot, state: PageState, confidence: number): string {
    const context = this.buildContext(snapshot, state, confidence);
    return context.summary;
  }
}