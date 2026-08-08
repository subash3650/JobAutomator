import { describe, expect, it } from 'vitest';
import { GoalPlanner } from '@/src/intelligence/planner/goalPlanner';
import { Goal, GoalStatus } from '@/src/intelligence/models/Goal';
import { PageState } from '@/src/intelligence/models/State';
import { createMemoryManager } from '@/src/intelligence/memory/sessionMemory';
import type { PageSnapshot, ElementSnapshot, PageMetadata, ViewportInfo } from '@/src/intelligence/models/Snapshot';
import type { SessionMemory } from '@/src/intelligence/models/Memory';

const emptyMetadata: PageMetadata = {
  hasModal: false,
  hasEasyApplyModal: false,
  hasJobDetails: false,
  isJobClosed: false,
  hasFormFields: false,
  hasValidationErrors: false,
  hasFileInput: false,
  hasTextarea: false,
  hasReviewButton: false,
  hasSubmitButton: false,
  hasNextButton: false,
  hasAuthWall: false,
  isTerminalState: false,
  stepperPresent: false,
  stepperCurrentStep: null,
  stepperTotalSteps: null,
  loadingIndicators: 0,
  formFieldsCount: 0,
  interactiveElementsCount: 0
};

const viewport: ViewportInfo = {
  width: 1280,
  height: 800,
  scrollX: 0,
  scrollY: 0,
  devicePixelRatio: 1
};

function makeSnapshot(state: PageState): PageSnapshot {
  return {
    id: `snap-${state}`,
    timestamp: Date.now(),
    url: 'https://www.linkedin.com/jobs',
    title: 'Jobs',
    visibleText: '',
    pageState: state,
    viewport,
    metadata: { ...emptyMetadata },
    elements: [] as ElementSnapshot[]
  };
}

function makeMemory(): SessionMemory {
  return createMemoryManager().session;
}

describe('GoalPlanner', () => {
  const planner = new GoalPlanner();

  it('creates a plan for APPLY_TO_JOB', () => {
    const plan = planner.createPlan(Goal.APPLY_TO_JOB, PageState.JOB_PAGE);
    expect(plan.goal).toBe(Goal.APPLY_TO_JOB);
    expect(plan.currentState).toBe(PageState.JOB_PAGE);
    expect(plan.steps.length).toBeGreaterThan(0);
    const last = plan.steps[plan.steps.length - 1];
    expect(plan.targetState).toBe(last?.expectedState);
  });

  it('creates a plan starting from the current state', () => {
    const fullPlan = planner.createPlan(Goal.APPLY_TO_JOB, PageState.SEARCH_PAGE);
    const laterPlan = planner.createPlan(Goal.APPLY_TO_JOB, PageState.UPLOAD_RESUME);
    expect(laterPlan.steps.length).toBeLessThan(fullPlan.steps.length);
    expect(laterPlan.currentState).toBe(PageState.UPLOAD_RESUME);
  });

  it('creates a context with pending status and a plan', () => {
    const snapshot = makeSnapshot(PageState.JOB_PAGE);
    const context = planner.createGoalContext(Goal.APPLY_TO_JOB, PageState.JOB_PAGE, snapshot, makeMemory());
    expect(context.goal).toBe(Goal.APPLY_TO_JOB);
    expect(context.status).toBe(GoalStatus.PENDING);
    expect(context.currentPlan).toBeDefined();
    expect(context.currentPlan?.goal).toBe(Goal.APPLY_TO_JOB);
  });

  it('returns the next step after the current state', () => {
    const plan = planner.createPlan(Goal.APPLY_TO_JOB, PageState.SEARCH_PAGE);
    const context = planner.createGoalContext(Goal.APPLY_TO_JOB, PageState.SEARCH_PAGE, makeSnapshot(PageState.SEARCH_PAGE), makeMemory());
    context.currentPlan = plan;
    const next = planner.nextStep(context, PageState.JOB_PAGE);
    expect(next).toBe(plan.steps[1]);
  });

  it('marks progress completed when the final state is reached', () => {
    const plan = planner.createPlan(Goal.APPLY_TO_JOB, PageState.SEARCH_PAGE);
    const context = planner.createGoalContext(Goal.APPLY_TO_JOB, PageState.SEARCH_PAGE, makeSnapshot(PageState.SEARCH_PAGE), makeMemory());
    context.currentPlan = plan;
    const last = plan.steps[plan.steps.length - 1];
    const finalState = last?.expectedState;
    const updated = planner.updateProgress(context, finalState ?? PageState.SUCCESS);
    expect(updated.status).toBe(GoalStatus.COMPLETED);
    expect(updated.progress).toBe(1);
  });
});
