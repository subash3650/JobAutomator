import { Goal } from '../models/Goal';
import { GoalStatus as GoalStatusEnum } from '../models/Goal';
import type { GoalContext, GoalStatus, Plan, PlanStep, PlanResult } from '../models/Goal';
import { PageState } from '../models/State';
import type { StateTransition } from '../models/State';
import type { PageSnapshot } from '../models/Snapshot';
import type { SessionMemory } from '../models/Memory';
import { StateMachine } from '../understanding/stateMachine';
import { KnowledgeLoader } from '../utils/yamlLoader';
import { logger } from '../utils/logging';

export interface GoalPlannerOptions {
  loader?: KnowledgeLoader;
  stateMachine?: StateMachine;
}

const GOAL_STATE_TRANSITIONS: Record<Goal, Array<{ from: PageState; to: PageState }>> = {
  [Goal.FIND_JOBS]: [
    { from: PageState.CONTENT_RENDERED, to: PageState.SEARCH_PAGE }
  ],
  [Goal.APPLY_TO_JOB]: [
    { from: PageState.SEARCH_PAGE, to: PageState.JOB_PAGE },
    { from: PageState.JOB_PAGE, to: PageState.APPLICATION_MODAL },
    { from: PageState.APPLICATION_MODAL, to: PageState.UPLOAD_RESUME },
    { from: PageState.UPLOAD_RESUME, to: PageState.QUESTION_PAGE },
    { from: PageState.UPLOAD_RESUME, to: PageState.REVIEW },
    { from: PageState.QUESTION_PAGE, to: PageState.REVIEW },
    { from: PageState.REVIEW, to: PageState.SUBMIT },
    { from: PageState.SUBMIT, to: PageState.SUCCESS }
  ],
  [Goal.COMPLETE_APPLICATION]: [
    { from: PageState.APPLICATION_MODAL, to: PageState.UPLOAD_RESUME },
    { from: PageState.UPLOAD_RESUME, to: PageState.QUESTION_PAGE },
    { from: PageState.UPLOAD_RESUME, to: PageState.REVIEW },
    { from: PageState.QUESTION_PAGE, to: PageState.REVIEW },
    { from: PageState.REVIEW, to: PageState.SUBMIT },
    { from: PageState.SUBMIT, to: PageState.SUCCESS }
  ],
  [Goal.UPLOAD_RESUME]: [
    { from: PageState.APPLICATION_MODAL, to: PageState.UPLOAD_RESUME },
    { from: PageState.UPLOAD_RESUME, to: PageState.QUESTION_PAGE },
    { from: PageState.UPLOAD_RESUME, to: PageState.REVIEW }
  ],
  [Goal.ANSWER_QUESTIONS]: [
    { from: PageState.APPLICATION_MODAL, to: PageState.QUESTION_PAGE },
    { from: PageState.QUESTION_PAGE, to: PageState.REVIEW }
  ],
  [Goal.REVIEW_AND_SUBMIT]: [
    { from: PageState.REVIEW, to: PageState.SUBMIT },
    { from: PageState.SUBMIT, to: PageState.SUCCESS }
  ],
  [Goal.CLOSE_DIALOG]: [
    { from: PageState.APPLICATION_MODAL, to: PageState.JOB_PAGE },
    { from: PageState.MODAL_OPEN, to: PageState.CONTENT_RENDERED },
    { from: PageState.REVIEW, to: PageState.APPLICATION_MODAL }
  ],
  [Goal.LOGIN]: [
    { from: PageState.LOGIN, to: PageState.SEARCH_PAGE },
    { from: PageState.LOGIN, to: PageState.JOB_PAGE },
    { from: PageState.LOGIN, to: PageState.CONTENT_RENDERED }
  ],
  [Goal.SEARCH]: [
    { from: PageState.CONTENT_RENDERED, to: PageState.SEARCH_PAGE }
  ],
  [Goal.FILTER]: [
    { from: PageState.SEARCH_PAGE, to: PageState.SEARCH_PAGE }
  ],
  [Goal.VIEW_DETAIL]: [
    { from: PageState.SEARCH_PAGE, to: PageState.JOB_PAGE }
  ]
};

export class GoalPlanner {
  private stateMachine: StateMachine;
  private loader: KnowledgeLoader;

  constructor(options: GoalPlannerOptions = {}) {
    this.loader = options.loader || KnowledgeLoader.getInstance();
    this.stateMachine = options.stateMachine || new StateMachine({ loader: this.loader });
  }

  createPlan(goal: Goal, currentState: PageState): Plan {
    const transitions = GOAL_STATE_TRANSITIONS[goal] || [];
    const steps: PlanStep[] = [];

    const startIndex = transitions.findIndex(t => t.from === currentState);
    const sequence = startIndex === -1 ? transitions : transitions.slice(startIndex);

    for (const transition of sequence) {
      const step: PlanStep = {
        id: `${goal}_step_${steps.length}`,
        intent: this.intentForTransition(transition.from, transition.to),
        action: this.actionForTransition(transition.from, transition.to),
        expectedState: transition.to,
        description: `Move from ${transition.from} to ${transition.to}`
      };
      steps.push(step);
    }

    const plan: Plan = {
      id: `${goal}_plan_${Date.now()}`,
      goal,
      currentState,
      targetState: steps[steps.length - 1]?.expectedState || currentState,
      steps,
      estimatedDuration: this.estimateDuration(steps),
      confidence: steps.length > 0 ? Math.min(0.9, 0.5 + steps.length * 0.1) : 0.3,
      createdAt: Date.now()
    };

    logger.debug(`Created plan for goal "${goal}" with ${steps.length} steps`, {
      target: plan.targetState
    });

    return plan;
  }

  createGoalContext(goal: Goal, currentState: PageState, snapshot: PageSnapshot, memory: SessionMemory): GoalContext {
    const plan = this.createPlan(goal, currentState);
    const now = Date.now();

    return {
      goal,
      status: GoalStatusEnum.PENDING,
      targetState: plan.targetState,
      currentPlan: plan,
      progress: 0,
      startedAt: now,
      updatedAt: now,
      metadata: {
        url: snapshot.url,
        stepCount: plan.steps.length,
        snapshotId: snapshot.id
      }
    };
  }

  nextStep(context: GoalContext, currentState: PageState): PlanStep | null {
    const plan = context.currentPlan;
    if (!plan) return null;

    const currentIndex = plan.steps.findIndex(s => s.expectedState === currentState);
    if (currentIndex >= 0 && currentIndex < plan.steps.length - 1) {
      return plan.steps[currentIndex + 1] || null;
    }

    if (currentIndex === -1) {
      const firstPending = plan.steps.find(s => s.expectedState !== currentState);
      return firstPending || plan.steps[0] || null;
    }

    return null;
  }

  updateProgress(context: GoalContext, currentState: PageState): GoalContext {
    const plan = context.currentPlan;
    if (!plan) return context;

    const currentIndex = plan.steps.findIndex(s => s.expectedState === currentState);
    context.progress = currentIndex >= 0 ? (currentIndex + 1) / plan.steps.length : context.progress;
    context.status = this.computeStatus(context, currentState);
    context.updatedAt = Date.now();

    logger.debug(`Goal progress updated: ${context.goal} -> ${(context.progress * 100).toFixed(0)}%`, {
      status: context.status
    });

    return context;
  }

  private computeStatus(context: GoalContext, currentState: PageState): GoalStatus {
    const plan = context.currentPlan;
    if (!plan) return context.status;

    const lastStep = plan.steps[plan.steps.length - 1];
    if (lastStep && currentState === lastStep.expectedState) {
      return GoalStatusEnum.COMPLETED;
    }

    return GoalStatusEnum.IN_PROGRESS;
  }

  private intentForTransition(from: PageState, to: PageState): string {
    const intentMap: Record<string, string> = {
      [`${PageState.SEARCH_PAGE}:${PageState.JOB_PAGE}`]: 'VIEW_DETAIL',
      [`${PageState.JOB_PAGE}:${PageState.APPLICATION_MODAL}`]: 'START_FLOW',
      [`${PageState.APPLICATION_MODAL}:${PageState.UPLOAD_RESUME}`]: 'UPLOAD_RESUME',
      [`${PageState.APPLICATION_MODAL}:${PageState.QUESTION_PAGE}`]: 'ANSWER_QUESTIONS',
      [`${PageState.UPLOAD_RESUME}:${PageState.QUESTION_PAGE}`]: 'NAVIGATE_FORWARD',
      [`${PageState.UPLOAD_RESUME}:${PageState.REVIEW}`]: 'NAVIGATE_FORWARD',
      [`${PageState.QUESTION_PAGE}:${PageState.REVIEW}`]: 'NAVIGATE_FORWARD',
      [`${PageState.REVIEW}:${PageState.SUBMIT}`]: 'SUBMIT_FINAL',
      [`${PageState.SUBMIT}:${PageState.SUCCESS}`]: 'SUBMIT_FINAL',
      [`${PageState.MODAL_OPEN}:${PageState.CONTENT_RENDERED}`]: 'DISMISS_DIALOG',
      [`${PageState.APPLICATION_MODAL}:${PageState.JOB_PAGE}`]: 'CANCEL_FLOW',
      [`${PageState.LOGIN}:${PageState.SEARCH_PAGE}`]: 'AUTHENTICATE'
    };

    return intentMap[`${from}:${to}`] || 'NAVIGATE_FORWARD';
  }

  private actionForTransition(from: PageState, to: PageState): PlanStep['action'] {
    if (to === PageState.SUCCESS || to === PageState.REVIEW) return 'verify';
    if (to === PageState.UPLOAD_RESUME) return 'upload';
    return 'click';
  }

  private estimateDuration(steps: PlanStep[]): number {
    return steps.reduce((total, step) => {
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
}

export function createGoalContext(
  goal: Goal,
  currentState: PageState,
  snapshot: PageSnapshot,
  memory: SessionMemory
): GoalContext {
  return new GoalPlanner().createGoalContext(goal, currentState, snapshot, memory);
}

export function createGoalPlan(goal: Goal, currentState: PageState): Plan {
  return new GoalPlanner().createPlan(goal, currentState);
}