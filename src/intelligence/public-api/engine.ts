import type { ElementSnapshot, PageSnapshot } from '../models/Snapshot';
import { PageState } from '../models/State';
import type { ScoredCandidate } from '../models/Candidate';
import type { ActionDecision, ActionResult, FindOptions, ClickOptions, FillOptions, SelectOptions, UploadOptions, VerifyOptions, IntentResult } from '../models/Decision';
import type { Goal, GoalContext, Plan, PlanResult } from '../models/Goal';
import type { SessionMemory } from '../models/Memory';
import type { FailureContext, RecoveryResult } from '../models/Recovery';
import type { InspectionData, InspectionOptions } from '../models/Inspection';
import type { ReplayRecord, ReplayResult, ReplayOptions } from '../models/Replay';
import type { LearningRecord } from '../models/Learning';
import { capturePageSnapshot } from '../snapshot/pageSnapshot';
import type { PageSnapshotOptions } from '../snapshot/pageSnapshot';
import { PageClassifier } from '../understanding/pageClassifier';
import { StateMachine } from '../understanding/stateMachine';
import { SessionMemoryManager } from '../memory/sessionMemory';
import { GoalPlanner } from '../planner/goalPlanner';
import { ActionPlanner } from '../planner/actionPlanner';
import { CandidateBuilder } from '../locator/candidateBuilder';
import { CandidateRanker } from '../locator/candidateRanker';
import { ActionExecutor } from '../executor/actionExecutor';
import { RecoveryEngine } from '../recovery/recoveryEngine';
import { PolicyRegistry } from '../recovery/policyRegistry';
import { LearningStoreManager } from '../learning/learningStore';
import { Inspector } from '../inspector/inspector';
import { ReplayStore } from '../replay/replayStore';
import { ReplayEngine } from '../replay/replayEngine';
import type { IntelligenceProvider } from '../providers/base';
import { RuleEngineProvider } from '../providers/ruleEngine';
import { KnowledgeLoader } from '../utils/yamlLoader';
import type { IntentThresholds } from '../utils/yamlLoader';
import { logger } from '../utils/logging';
import { SCORING_THRESHOLDS } from '../utils/constants';

export interface NextActionDecision {
  state: PageState;
  stateConfidence: number;
  goal: string;
  intent: string;
  candidate: ScoredCandidate | null;
  element: HTMLElement | null;
  confidence: number;
  reasoning: string[];
  fallback: boolean;
  snapshotId: string;
  terminal: boolean;
  terminalReason?: string;
}

/**
 * Maps state categories to ordered lists of intents to try.
 * The engine iterates through these in priority order and picks
 * the first intent that produces a usable candidate.
 */
const STATE_INTENT_PRIORITIES: Record<string, string[]> = {
  // Review/summary step → try submit first, then navigate forward
  review: ['SUBMIT_FINAL', 'REVIEW_ENTRY', 'NAVIGATE_FORWARD'],
  // Submit in progress → look for confirmation or dismiss
  submit: ['SUBMIT_FINAL', 'CONFIRM_ACTION'],
  // Form with fields → navigate forward or skip
  form_active: ['NAVIGATE_FORWARD', 'SKIP_STEP'],
  // Application modal open → navigate forward or skip
  application_modal: ['NAVIGATE_FORWARD', 'SKIP_STEP'],
  // Resume upload step → navigate forward after upload
  upload_resume: ['NAVIGATE_FORWARD', 'SKIP_STEP'],
  // Question page → navigate forward
  question_page: ['NAVIGATE_FORWARD', 'SKIP_STEP'],
  // Modal open (generic) → navigate forward or dismiss
  modal_open: ['NAVIGATE_FORWARD', 'DISMISS_DIALOG', 'CONFIRM_ACTION'],
  // Validation error → try forward again (after fields corrected)
  validation_error: ['NAVIGATE_FORWARD'],
  // Content rendered → look for start flow or navigate
  content_rendered: ['START_FLOW', 'QUICK_START_FLOW', 'NAVIGATE_FORWARD'],
  // Terminal / success → nothing to do
  success: [],
};

const TERMINAL_STATES = new Set<string>([
  PageState.SUCCESS,
]);

export interface IntelligenceEngineOptions {
  loader?: KnowledgeLoader;
  provider?: IntelligenceProvider;
  memory?: SessionMemoryManager;
  persistMemory?: boolean;
  platform?: string;
}

export class IntelligenceEngine {
  private loader: KnowledgeLoader;
  private provider: IntelligenceProvider;
  private memoryManager: SessionMemoryManager;
  private classifier: PageClassifier;
  private stateMachine: StateMachine;
  private goalPlanner: GoalPlanner;
  private actionPlanner: ActionPlanner;
  private candidateBuilder: CandidateBuilder;
  private candidateRanker: CandidateRanker;
  private executor: ActionExecutor;
  private recoveryEngine: RecoveryEngine;
  private policyRegistry: PolicyRegistry;
  private learningStore: LearningStoreManager;
  private inspector: Inspector;
  private replayStore: ReplayStore;
  private replayEngine: ReplayEngine;
  private platform: string;

  constructor(options: IntelligenceEngineOptions = {}) {
    this.loader = options.loader || KnowledgeLoader.getInstance();
    this.platform = options.platform || 'unknown';

    this.memoryManager = options.memory || new SessionMemoryManager({ platform: this.platform });
    this.classifier = new PageClassifier(this.loader);
    this.stateMachine = new StateMachine({ loader: this.loader });
    this.goalPlanner = new GoalPlanner({ loader: this.loader, stateMachine: this.stateMachine });
    this.actionPlanner = new ActionPlanner();
    this.candidateBuilder = new CandidateBuilder({ loader: this.loader });
    this.candidateRanker = new CandidateRanker();
    this.executor = new ActionExecutor();
    this.policyRegistry = new PolicyRegistry();
    this.recoveryEngine = new RecoveryEngine({ registry: this.policyRegistry });
    this.learningStore = new LearningStoreManager({ persistToStorage: options.persistMemory ?? false });
    this.inspector = new Inspector();
    this.replayStore = new ReplayStore();
    this.replayEngine = new ReplayEngine({ store: this.replayStore });

    this.provider = options.provider || new RuleEngineProvider({ loader: this.loader, platform: this.platform });

    this.initializeStateMachine();
  }

  get memory(): SessionMemoryManager {
    return this.memoryManager;
  }

  get learning(): LearningStoreManager {
    return this.learningStore;
  }

  get replays(): ReplayStore {
    return this.replayStore;
  }

  get platformName(): string {
    return this.platform;
  }

  private initializeStateMachine(): void {
    const initialState = this.classifyCurrentPage().state;
    this.stateMachine.initialize(initialState);
  }

  snapshot(options?: PageSnapshotOptions): PageSnapshot {
    return capturePageSnapshot(options);
  }

  async snapshotAsync(options?: PageSnapshotOptions): Promise<PageSnapshot> {
    return capturePageSnapshot(options);
  }

  classify(snapshot?: PageSnapshot): { state: PageState; confidence: number; signals: any[] } {
    const snap = snapshot || capturePageSnapshot();
    const result = this.classifier.classify(snap);
    return {
      state: result.state,
      confidence: result.confidence,
      signals: result.signals
    };
  }

  private classifyCurrentPage(): { state: PageState; confidence: number; signals: any[] } {
    return this.classify();
  }

  plan(goal: Goal): { plan: Plan; context: GoalContext } {
    const snapshot = capturePageSnapshot();
    const classification = this.classifier.classify(snapshot);
    const plan = this.goalPlanner.createPlan(goal, classification.state);
    const context = this.goalPlanner.createGoalContext(goal, classification.state, snapshot, this.memoryManager.session);
    context.currentPlan = plan;

    this.memoryManager.session.currentGoal = context;

    return { plan, context };
  }

  async executeGoal(goal: Goal): Promise<PlanResult> {
    const { plan, context } = this.plan(goal);
    const snapshot = capturePageSnapshot();
    const actionPlan = this.actionPlanner.buildActionPlan(plan, snapshot, this.memoryManager.session);

    if (actionPlan.blockedReason) {
      return {
        success: false,
        completedSteps: 0,
        failedStep: null,
        error: actionPlan.blockedReason,
        finalState: snapshot.pageState
      };
    }

    let completedSteps = 0;

    for (let i = actionPlan.currentStepIndex; i < plan.steps.length; i++) {
      const step = plan.steps[i];
      if (!step) continue;

      const stepResult = await this.executeStep(step);

      if (!stepResult.success) {
        const recovery = await this.attemptRecovery(step.intent, step.action, stepResult.error || 'Step failed');

        if (!recovery.success) {
          return {
            success: false,
            completedSteps,
            failedStep: step,
            error: stepResult.error || 'Step failed',
            finalState: this.classifyCurrentPage().state
          };
        }
      }

      completedSteps++;
      context.progress = (completedSteps / plan.steps.length);
      this.memoryManager.session.currentGoal = context;
    }

    return {
      success: true,
      completedSteps,
      failedStep: null,
      finalState: this.classifyCurrentPage().state
    };
  }

  private async executeStep(step: Plan['steps'][0]): Promise<ActionResult> {
    const snapshot = capturePageSnapshot();
    const decision = this.decide(step.intent, snapshot);

    if (!decision.winner) {
      return {
        success: false,
        intent: step.intent,
        action: step.action,
        target: null,
        durationMs: 0,
        error: decision.reasoning,
        stateChanged: false,
        previousState: this.classifyCurrentPage().state,
        newState: null
      };
    }

    switch (step.action) {
      case 'click':
        return this.executor.click(decision.winner, { waitForState: step.expectedState }, this.memoryManager.session);
      case 'fill':
        return this.executor.fill(decision.winner, {
          value: String(step.params?.value || ''),
          verify: true
        }, this.memoryManager.session);
      case 'select':
        return this.executor.select(decision.winner, {
          option: String(step.params?.option || ''),
          verify: true
        }, this.memoryManager.session);
      case 'upload':
        return this.executor.upload(decision.winner, {
          file: step.params?.file as File,
          verify: true
        }, this.memoryManager.session);
      case 'verify':
        return this.executor.verify(decision.winner, { expectedState: step.expectedState }, this.memoryManager.session);
      case 'wait':
        await this.executor.wait(1000);
        return {
          success: true,
          intent: step.intent,
          action: 'wait',
          target: null,
          durationMs: 1000,
          stateChanged: false,
          previousState: this.classifyCurrentPage().state,
          newState: null
        };
      case 'navigate':
        return {
          success: true,
          intent: step.intent,
          action: 'navigate',
          target: null,
          durationMs: 0,
          stateChanged: false,
          previousState: this.classifyCurrentPage().state,
          newState: null
        };
      default:
        return {
          success: false,
          intent: step.intent,
          action: step.action,
          target: null,
          durationMs: 0,
          error: `Unsupported action: ${step.action}`,
          stateChanged: false,
          previousState: this.classifyCurrentPage().state,
          newState: null
        };
    }
  }

  find(intent: string, options: FindOptions = {}): ActionDecision {
    return this.decide(intent, undefined, options);
  }

  decide(intent: string, snapshot?: PageSnapshot, options: FindOptions = {}): ActionDecision {
    const started = Date.now();
    const snap = snapshot || capturePageSnapshot();
    const candidates = this.candidateBuilder.buildCandidates(intent, snap, this.memoryManager.session);
    const rankResult = this.candidateRanker.rank(intent, candidates, this.memoryManager.session, {
      maxCandidates: options.maxCandidates,
      minConfidence: options.minConfidence || SCORING_THRESHOLDS.MIN_CONFIDENCE
    });

    const decision: ActionDecision = {
      intent,
      winner: rankResult.winner,
      candidates: rankResult.ranked,
      confidence: rankResult.confidence,
      reasoning: rankResult.reasoning,
      executionTimeMs: Date.now() - started,
      snapshotId: snap.id,
      timestamp: Date.now(),
      alternatives: rankResult.ranked.slice(1),
      requiresVerification: rankResult.isHighConfidence ? false : true,
      verificationIntent: rankResult.isHighConfidence ? undefined : 'VERIFY'
    };

    try {
      decision.pageState = this.classifier.classify(snap).state;
    } catch {
      /* classification is non-fatal for decisions */
    }

    this.memoryManager.recordDecision(
      intent,
      rankResult.ranked,
      rankResult.winner,
      rankResult.confidence,
      rankResult.reasoning,
      decision.executionTimeMs,
      snap.id
    );

    return decision;
  }

  decideNextAction(snapshot?: PageSnapshot): NextActionDecision {
    const snap = snapshot || capturePageSnapshot();
    const classification = this.classify(snap);
    const state = classification.state;
    
    // Check if terminal state
    if (TERMINAL_STATES.has(state)) {
      return {
        state,
        stateConfidence: classification.confidence,
        goal: 'COMPLETE_APPLICATION',
        intent: 'NONE',
        candidate: null,
        element: null,
        confidence: 1,
        reasoning: [`Reached terminal state: ${state}`],
        fallback: false,
        snapshotId: snap.id,
        terminal: true,
      };
    }

    const stateKey = state.toLowerCase();
    const intentsToTry = STATE_INTENT_PRIORITIES[stateKey] || ['NAVIGATE_FORWARD'];
    
    let bestDecision: ActionDecision | null = null;
    let bestElement: HTMLElement | null = null;
    let bestIntent = '';
    
    // Evaluate intents in priority order
    for (const intent of intentsToTry) {
      const decision = this.decide(intent, snap);
      const thresholds = this.getIntentThresholds(intent);
      
      if (decision.winner && decision.confidence >= thresholds.minimum) {
        const element = this.resolveCandidateElement(decision.winner);
        if (element) {
          bestDecision = decision;
          bestElement = element;
          bestIntent = intent;
          
          // If we meet preferred threshold, we stop and use this
          if (decision.confidence >= thresholds.preferred) {
            break;
          }
        }
      }
    }

    if (!bestDecision || !bestDecision.winner || !bestElement) {
      return {
        state,
        stateConfidence: classification.confidence,
        goal: 'ADVANCE_FLOW',
        intent: intentsToTry[0] || 'UNKNOWN',
        candidate: null,
        element: null,
        confidence: 0,
        reasoning: [`No usable candidate found for state ${state}`],
        fallback: true,
        snapshotId: snap.id,
        terminal: false,
      };
    }

    const thresholds = this.getIntentThresholds(bestIntent);
    const fallback = bestDecision.confidence < thresholds.preferred;
    const reasoning = this.buildIntentReasoning(bestDecision, thresholds, bestElement);

    return {
      state,
      stateConfidence: classification.confidence,
      goal: 'ADVANCE_FLOW',
      intent: bestIntent,
      candidate: bestDecision.winner,
      element: bestElement,
      confidence: bestDecision.confidence,
      reasoning,
      fallback,
      snapshotId: snap.id,
      terminal: false,
    };
  }

  async findIntent(intent: string, options: FindOptions = {}): Promise<IntentResult> {
    const started = Date.now();
    if (!this.loader.getKnowledge()) {
      await this.loader.load();
    }
    const decision = this.decide(intent, undefined, options);
    const thresholds = this.getIntentThresholds(intent);

    const winner = decision.winner;
    const confidence = decision.confidence;
    const element = winner ? this.resolveCandidateElement(winner) : null;

    const fallback = !element || confidence < thresholds.preferred;
    const reasoning = this.buildIntentReasoning(decision, thresholds, element);
    const usedKnowledge = this.buildUsedKnowledge(intent, winner);

    this.logIntentDecision(intent, decision, thresholds, element, fallback, usedKnowledge);

    return {
      element,
      intent,
      confidence,
      reasoning,
      usedKnowledge,
      fallback,
      executionTimeMs: decision.executionTimeMs || (Date.now() - started),
      candidates: decision.candidates,
      snapshotId: decision.snapshotId,
      timestamp: Date.now()
    };
  }

  private getIntentThresholds(intent: string): IntentThresholds {
    const def = this.loader.getIntent(intent);
    if (def?.thresholds) return def.thresholds;
    return {
      minimum: SCORING_THRESHOLDS.MIN_CONFIDENCE,
      preferred: SCORING_THRESHOLDS.HIGH_CONFIDENCE,
      maximum: SCORING_THRESHOLDS.VERY_HIGH_CONFIDENCE
    };
  }

  private resolveCandidateElement(candidate: ScoredCandidate): HTMLElement | null {
    if (typeof document === 'undefined') return null;

    const selectors = [candidate.selector, ...(candidate.alternativeSelectors || [])];
    for (const selector of selectors) {
      if (!selector) continue;
      try {
        const el = document.querySelector(selector) as HTMLElement;
        if (el) return el;
      } catch {
        // invalid selector - try the next one
      }
    }

    const snapshot = candidate.elementSnapshot;
    if (snapshot) {
      const id = snapshot.attributes['id'];
      if (id) {
        const el = document.getElementById(id);
        if (el) return el;
      }

      if (snapshot.ariaLabel) {
        try {
          const el = document.querySelector(`[aria-label="${CSS.escape(snapshot.ariaLabel)}"]`) as HTMLElement;
          if (el) return el;
        } catch {
          // invalid selector - try the next one
        }
      }

      return this.resolveBySnapshotSignature(snapshot);
    }

    return null;
  }

  private resolveBySnapshotSignature(snapshot: ElementSnapshot): HTMLElement | null {
    const tagSelector = snapshot.tagName || (snapshot.ariaRole === 'button' ? 'button' : '');
    if (!tagSelector) return null;

    const elements = Array.from(document.querySelectorAll(tagSelector));
    const snapText = (snapshot.text || '').replace(/\s+/g, ' ').trim();
    const snapClasses = (snapshot.attributes['class'] || '').split(/\s+/).filter(Boolean);

    const match = elements.find((el) => {
      if (!(el instanceof HTMLElement)) return false;

      const elText = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (snapText && elText !== snapText) return false;

      if (snapshot.ariaLabel && el.getAttribute('aria-label') !== snapshot.ariaLabel) return false;

      if (snapClasses.length > 0) {
        const elClasses = el.classList;
        for (const cls of snapClasses) {
          if (!elClasses.contains(cls)) return false;
        }
      }

      return true;
    });

    return (match as HTMLElement) || null;
  }

  private buildIntentReasoning(
    decision: ActionDecision,
    thresholds: IntentThresholds,
    element: HTMLElement | null
  ): string[] {
    const reasoning: string[] = [];

    if (!decision.winner) {
      reasoning.push(`No candidate above minimum threshold (${thresholds.minimum})`);
      return reasoning;
    }

    reasoning.push(`Winner ${decision.winner.elementId} (${decision.confidence.toFixed(2)})`);

    const scores = decision.winner.scores;
    if (scores.text >= 0.5) reasoning.push('Text similarity');
    if (scores.aria >= 0.5) reasoning.push('ARIA / accessible name');
    if (scores.role >= 0.5) reasoning.push('Role / element type');
    if (scores.selector >= 0.5) reasoning.push('Knowledge selectors');
    if (scores.position >= 0.5) reasoning.push('Position');
    if (scores.visual >= 0.5) reasoning.push('Visual prominence');
    if (scores.history >= 0.5) reasoning.push('Historical confidence');

    if (element) {
      reasoning.push('Element resolved in DOM');
    } else {
      reasoning.push('Element not found in DOM');
    }

    if (decision.confidence < thresholds.preferred) {
      reasoning.push(`Confidence below preferred threshold (${thresholds.preferred})`);
    }

    return reasoning;
  }

  private buildUsedKnowledge(intent: string, winner: ScoredCandidate | null): string[] {
    const used: string[] = [];
    const intentDef = this.loader.getIntent(intent);
    if (intentDef) used.push(`intent:${intentDef.name}`);
    if (this.platform !== 'unknown') used.push(`platform:${this.platform}`);
    if (winner) {
      if (winner.scores.selector >= 0.5) used.push('knowledge:selectors');
      if (winner.scores.visual >= 0.5) used.push('knowledge:visual_patterns');
      if (winner.scores.position >= 0.5) used.push('knowledge:position_hints');
    }
    return used;
  }

  private logIntentDecision(
    intent: string,
    decision: ActionDecision,
    thresholds: IntentThresholds,
    element: HTMLElement | null,
    fallback: boolean,
    usedKnowledge: string[] = []
  ): void {
    const lines: string[] = [];
    lines.push('[Intelligence]');
    lines.push('Knowledge Loaded');
    lines.push(`Intent: ${intent}`);
    lines.push(`Goal: ${this.humanizeGoal(intent)}`);
    lines.push(`State: ${decision.pageState ?? 'unknown'}`);
    lines.push(`Candidates: ${decision.candidates.length}`);

    const winner = decision.winner;
    if (usedKnowledge.length > 0) {
      lines.push(`Knowledge: ${usedKnowledge.join(', ')}`);
    } else {
      lines.push('Knowledge: none');
    }
    if (winner) {
      lines.push(`DOM: ${this.domSignature(winner)}`);
    }

    if (!fallback && winner && element) {
      const text = (winner.elementSnapshot?.text || winner.elementSnapshot?.ariaLabel || element.textContent || '').trim();
      lines.push('Top Candidate');
      lines.push(`Text: ${text}`);
      lines.push(`Confidence: ${decision.confidence.toFixed(2)}`);
      lines.push(`Reason: ${this.shortReasons(winner)}`);
      lines.push('Decision: Use Intelligence');
    } else {
      if (winner) {
        lines.push(`Fallback: Confidence ${decision.confidence.toFixed(2)} below preferred ${thresholds.preferred}`);
      } else {
        lines.push(`Fallback: No candidate above threshold ${thresholds.minimum}`);
      }
      lines.push('Legacy selector used');
    }

    lines.push(`Execution: ${decision.executionTimeMs}ms`);

    logger.info(lines.join('\n'));
  }

  private humanizeGoal(intent: string): string {
    const def = this.loader.getIntent(intent);
    const synonym = def?.synonyms?.[0];
    if (synonym) {
      const primary = synonym.charAt(0).toUpperCase() + synonym.slice(1);
      return `${primary} (${intent.replace(/_/g, ' ').toLowerCase()})`;
    }
    return intent.replace(/_/g, ' ').toLowerCase();
  }

  private domSignature(candidate: ScoredCandidate): string {
    const snap = candidate.elementSnapshot;
    if (!snap) return candidate.selector || candidate.elementId;
    const id = snap.attributes['id'];
    const classes = (snap.attributes['class'] ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    let sig = snap.tagName.toLowerCase();
    if (id) sig += `#${id}`;
    if (classes.length > 0) sig += `.${classes.join('.')}`;
    return sig;
  }

  private shortReasons(candidate: ScoredCandidate): string {
    const reasons: string[] = [];
    const scores = candidate.scores;
    if (scores.text >= 0.5) reasons.push('Matched text');
    if (scores.aria >= 0.5) reasons.push('ARIA');
    if (scores.role >= 0.5) reasons.push('Primary button');
    if (scores.selector >= 0.5) reasons.push('Knowledge');
    if (scores.position >= 0.5) reasons.push('Position');
    if (scores.visual >= 0.5) reasons.push('Visibility');
    if (scores.history >= 0.5) reasons.push('History');
    return reasons.length > 0 ? reasons.join(', ') : 'Base score';
  }

  async click(intent: string, options: ClickOptions = {}): Promise<ActionResult> {
    const decision = this.decide(intent, undefined, options);
    if (!decision.winner) {
      return {
        success: false,
        intent,
        action: 'click',
        target: null,
        durationMs: 0,
        error: decision.reasoning,
        stateChanged: false,
        previousState: this.classifyCurrentPage().state,
        newState: null
      };
    }

    return this.executor.click(decision.winner, options, this.memoryManager.session);
  }

  async fill(intent: string, options: FillOptions): Promise<ActionResult> {
    const decision = this.decide(intent, undefined, options);
    if (!decision.winner) {
      return {
        success: false,
        intent,
        action: 'fill',
        target: null,
        durationMs: 0,
        error: decision.reasoning,
        stateChanged: false,
        previousState: this.classifyCurrentPage().state,
        newState: null
      };
    }

    return this.executor.fill(decision.winner, options, this.memoryManager.session);
  }

  async select(intent: string, options: SelectOptions): Promise<ActionResult> {
    const decision = this.decide(intent, undefined, options);
    if (!decision.winner) {
      return {
        success: false,
        intent,
        action: 'select',
        target: null,
        durationMs: 0,
        error: decision.reasoning,
        stateChanged: false,
        previousState: this.classifyCurrentPage().state,
        newState: null
      };
    }

    return this.executor.select(decision.winner, options, this.memoryManager.session);
  }

  async upload(intent: string, options: UploadOptions): Promise<ActionResult> {
    const decision = this.decide(intent, undefined, options);
    if (!decision.winner) {
      return {
        success: false,
        intent,
        action: 'upload',
        target: null,
        durationMs: 0,
        error: decision.reasoning,
        stateChanged: false,
        previousState: this.classifyCurrentPage().state,
        newState: null
      };
    }

    return this.executor.upload(decision.winner, options, this.memoryManager.session);
  }

  async verify(intent: string, options: VerifyOptions = {}): Promise<ActionResult> {
    const decision = this.decide(intent, undefined, options);
    return this.executor.verify(decision.winner, options, this.memoryManager.session);
  }

  async recover(failure: Omit<FailureContext, 'timestamp' | 'memory' | 'lastAction'>): Promise<RecoveryResult> {
    const context: FailureContext = {
      ...failure,
      timestamp: Date.now(),
      memory: this.memoryManager.session,
      lastAction: this.memoryManager.getLastAction()
    };

    return this.recoveryEngine.recover(context);
  }

  async inspect(options: InspectionOptions): Promise<InspectionData> {
    return this.inspector.inspect(options);
  }

  async learn(outcome: Omit<LearningRecord, 'id' | 'timestamp'>): Promise<LearningRecord> {
    return this.learningStore.addRecord(outcome);
  }

  async recordReplay(record: ReplayRecord): Promise<ReplayRecord> {
    return this.replayStore.saveRecord(record);
  }

  async replay(recordId: string, options?: ReplayOptions): Promise<ReplayResult> {
    return this.replayEngine.replay(recordId, options);
  }

  setGoal(goal: Goal): void {
    this.plan(goal);
  }

  updateMemoryFromAction(action: ActionResult): void {
    const previousState = this.memoryManager.getCurrentState();
    this.memoryManager.recordAction({
      intent: action.intent,
      action: action.action,
      target: action.target,
      result: action.success ? 'success' : 'failure',
      durationMs: action.durationMs,
      snapshotId: action.newSnapshotId || this.memoryManager.session.currentSnapshotId || '',
      stateBefore: action.previousState,
      stateAfter: action.newState || null
    });

    if (action.newState) {
      this.memoryManager.recordState(action.newState, action.intent, window.location.href, 0.8);
    } else {
      void previousState;
    }
  }

  async attemptRecovery(intent: string, action: string, error: string): Promise<RecoveryResult> {
    const currentState = this.classifyCurrentPage().state;
    return this.recover({
      trigger: { type: 'verification_failed', intent, state: currentState },
      intent,
      action: (action as FailureContext['action']) || 'click',
      snapshotId: this.memoryManager.session.currentSnapshotId || '',
      error,
      attemptNumber: 1
    });
  }
}

export function createEngine(options?: IntelligenceEngineOptions): IntelligenceEngine {
  return new IntelligenceEngine(options);
}