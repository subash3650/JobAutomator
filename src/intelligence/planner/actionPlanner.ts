import { Goal } from '../models/Goal';
import type { PlanStep, Plan } from '../models/Goal';
import { PageState } from '../models/State';
import type { PageSnapshot } from '../models/Snapshot';
import type { SessionMemory } from '../models/Memory';
import { logger } from '../utils/logging';

export interface ActionPlanResult {
  steps: PlanStep[];
  currentStepIndex: number;
  completed: boolean;
  blockedReason: string | null;
}

export class ActionPlanner {
  buildActionPlan(plan: Plan, snapshot: PageSnapshot, memory: SessionMemory): ActionPlanResult {
    const currentState = snapshot.pageState || PageState.UNKNOWN;
    let currentStepIndex = 0;
    let blockedReason: string | null = null;

    const executableSteps = plan.steps.filter(step => {
      if (step.precondition) {
        try {
          return step.precondition(memory, snapshot);
        } catch {
          return true;
        }
      }
      return true;
    });

    const currentStep = plan.steps.findIndex(step => step.expectedState === currentState);
    if (currentStep >= 0) {
      currentStepIndex = Math.min(currentStep + 1, plan.steps.length - 1);
    } else {
      currentStepIndex = 0;
    }

    const blockedStates = this.checkBlockedStates(snapshot, memory);
    if (blockedStates) {
      blockedReason = blockedStates;
      return {
        steps: plan.steps,
        currentStepIndex,
        completed: false,
        blockedReason
      };
    }

    const done = this.isPlanComplete(plan, snapshot);
    if (done) {
      return {
        steps: plan.steps,
        currentStepIndex: plan.steps.length - 1,
        completed: true,
        blockedReason: null
      };
    }

    logger.debug(`Action plan built: ${executableSteps.length}/${plan.steps.length} steps`);

    return {
      steps: executableSteps,
      currentStepIndex,
      completed: false,
      blockedReason: null
    };
  }

  getNextAction(plan: Plan, currentState: PageState): PlanStep | null {
    const currentIndex = plan.steps.findIndex(s => s.expectedState === currentState);

    if (currentIndex === -1) {
      return plan.steps[0] || null;
    }

    if (currentIndex >= plan.steps.length - 1) {
      return null;
    }

    return plan.steps[currentIndex + 1] || null;
  }

  shouldExecute(step: PlanStep, currentState: PageState): boolean {
    return step.expectedState !== currentState;
  }

  getFallbackStep(step: PlanStep, currentState: PageState): PlanStep | null {
    if (!step.fallback || step.fallback.length === 0) return null;

    const fallback = step.fallback.find(f => f.expectedState !== currentState);
    return fallback || step.fallback[0] || null;
  }

  estimateDuration(plan: Plan): number {
    return plan.steps.reduce((total, step) => {
      switch (step.action) {
        case 'click': return total + 1500;
        case 'fill': return total + 800;
        case 'upload': return total + 3000;
        case 'select': return total + 800;
        case 'verify': return total + 1000;
        case 'wait': return total + 2000;
        case 'navigate': return total + 2500;
        default: return total + 1000;
      }
    }, 0);
  }

  private isPlanComplete(plan: Plan, snapshot: PageSnapshot): boolean {
    const lastStep = plan.steps[plan.steps.length - 1];
    if (!lastStep) return true;

    return lastStep.expectedState === snapshot.pageState;
  }

  private checkBlockedStates(snapshot: PageSnapshot, memory: SessionMemory): string | null {
    if (snapshot.metadata.hasAuthWall) {
      return 'Authentication required to continue';
    }

    if (snapshot.metadata.isJobClosed) {
      return 'Job is closed or no longer accepting applications';
    }

    const failedIntents = memory.failedIntents;
    const totalFailures = Array.from(failedIntents.values()).reduce((sum, count) => sum + count, 0);
    if (totalFailures >= 5) {
      return 'Too many failed attempts, pausing to avoid repeated failures';
    }

    return null;
  }
}

export function buildActionPlan(plan: Plan, snapshot: PageSnapshot, memory: SessionMemory): ActionPlanResult {
  return new ActionPlanner().buildActionPlan(plan, snapshot, memory);
}