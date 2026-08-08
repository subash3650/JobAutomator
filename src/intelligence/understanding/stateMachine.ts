import { PageState, STATE_TRANSITIONS } from '../models/State';
import type { StateContext, StateTransition } from '../models/State';
import type { PageSnapshot } from '../models/Snapshot';
import type { SessionMemory } from '../models/Memory';
import { KnowledgeLoader } from '../utils/yamlLoader';
import { logger } from '../utils/logging';

export interface TransitionResult {
  allowed: boolean;
  from: PageState;
  to: PageState | null;
  trigger: string | null;
  reason: string;
  availableTransitions: string[];
}

export interface StateMachineOptions {
  loader?: KnowledgeLoader;
  maxHistory?: number;
}

export class StateMachine {
  private loader: KnowledgeLoader;
  private history: StateContext[] = [];
  private maxHistory: number;

  constructor(options: StateMachineOptions = {}) {
    this.loader = options.loader || KnowledgeLoader.getInstance();
    this.maxHistory = options.maxHistory || 20;
  }

  get currentState(): PageState | null {
    const last = this.history[this.history.length - 1];
    return last ? last.currentState : null;
  }

  initialize(state: PageState, confidence = 1, signals: StateContext['signals'] = []): void {
    this.history = [{
      currentState: state,
      previousState: null,
      confidence,
      signals,
      timestamp: Date.now()
    }];
  }

  transition(
    from: PageState,
    snapshot: PageSnapshot,
    memory: SessionMemory,
    trigger?: string
  ): TransitionResult {
    const validTransitions = this.getValidTransitions(from);

    const candidate = validTransitions.find(t =>
      trigger ? t.trigger === trigger : this.canAutoTransition(t, snapshot, memory)
    );

    if (!candidate) {
      return {
        allowed: false,
        from,
        to: null,
        trigger: null,
        reason: `No valid transition from ${from}`,
        availableTransitions: validTransitions.map(t => t.to)
      };
    }

    this.pushState(candidate.to, snapshot, memory);

    logger.debug(`State transition: ${from} -> ${candidate.to} (${candidate.trigger})`);

    return {
      allowed: true,
      from,
      to: candidate.to,
      trigger: candidate.trigger,
      reason: `Transited via ${candidate.trigger}`,
      availableTransitions: validTransitions.map(t => t.to)
    };
  }

  getValidTransitions(state: PageState): StateTransition[] {
    const knowledgeTransitions = this.loader.getState(state)?.valid_transitions || [];
    const modelTransitions = STATE_TRANSITIONS.filter(t => t.from === state || t.from === '*');

    const merged = new Map<string, StateTransition>();

    for (const t of modelTransitions) {
      merged.set(t.to, t);
    }

    for (const kt of knowledgeTransitions) {
      const mapped = this.mapKnowledgeTransition(kt);
      if (mapped) {
        merged.set(mapped.to, mapped);
      }
    }

    return Array.from(merged.values());
  }

  canAutoTransition(t: StateTransition, snapshot: PageSnapshot, memory: SessionMemory): boolean {
    if (t.conditions) {
      try {
        return t.conditions(snapshot, memory);
      } catch {
        return false;
      }
    }
    return false;
  }

  getAvailableActions(state: PageState): string[] {
    const transitions = this.getValidTransitions(state);
    return transitions.map(t => t.trigger);
  }

  getHistory(): StateContext[] {
    return [...this.history];
  }

  getLastTransition(): { from: PageState; to: PageState; trigger: string; timestamp: number } | null {
    if (this.history.length < 2) return null;
    const current = this.history[this.history.length - 1];
    const previous = this.history[this.history.length - 2];
    if (!current || !previous) return null;
    return {
      from: previous.currentState,
      to: current.currentState,
      trigger: previous.signals[0]?.type || 'unknown',
      timestamp: current.timestamp
    };
  }

  private canAutoTransitionKnowledge(
    transition: { to: string; trigger: string },
    snapshot: PageSnapshot,
    memory: SessionMemory
  ): boolean {
    switch (transition.trigger) {
      case 'content_stable':
        return !snapshot.metadata.loadingIndicators;
      case 'validation_passed':
        return !snapshot.metadata.hasValidationErrors;
      case 'validation_failed':
        return snapshot.metadata.hasValidationErrors;
      case 'submission_accepted':
        return snapshot.metadata.isTerminalState;
      case 'modal_closed':
        return !snapshot.metadata.hasModal;
      case 'modal_opened':
        return snapshot.metadata.hasModal;
      case 'file_input_detected':
        return snapshot.metadata.hasFileInput;
      case 'textarea_detected':
        return snapshot.metadata.hasTextarea;
      case 'review_button_detected':
        return snapshot.metadata.hasReviewButton;
      case 'submit_clicked':
        return snapshot.metadata.hasSubmitButton;
      case 'next_clicked':
        return snapshot.metadata.hasNextButton;
      case 'auth_detected':
        return snapshot.metadata.hasAuthWall;
      default:
        return false;
    }
  }

  private mapKnowledgeTransition(kt: {
    to: string;
    trigger: string;
    min_duration_ms?: number;
    condition?: string;
  }): StateTransition | null {
    const to = kt.to.toUpperCase() as PageState;
    const trigger = this.mapTrigger(kt.trigger);

    if (!Object.values(PageState).includes(to)) return null;
    if (!trigger) return null;

    return {
      from: this.currentState || PageState.UNKNOWN,
      to,
      trigger,
      conditions: (snapshot, memory) => this.canAutoTransitionKnowledge(
        { to: kt.to, trigger: kt.trigger },
        snapshot,
        memory
      )
    };
  }

  private mapTrigger(trigger: string): StateTransition['trigger'] | null {
    const mapping: Record<string, StateTransition['trigger']> = {
      'click': 'click',
      'navigate': 'navigate',
      'modal_open': 'modal_open',
      'modal_closed': 'modal_close',
      'modal_opened': 'modal_open',
      'form_submit': 'form_submit',
      'timeout': 'timeout',
      'validation_pass': 'validation_pass',
      'validation_passed': 'validation_pass',
      'validation_fail': 'validation_fail',
      'validation_failed': 'validation_fail',
      'content_stable': 'content_stable',
      'auth_wall': 'auth_wall',
      'auth_detected': 'auth_wall',
      'form_detected': 'click',
      'job_card_clicked': 'click',
      'easy_apply_clicked': 'click',
      'cta_clicked': 'click',
      'submission_accepted': 'form_submit',
      'submission_rejected': 'validation_fail',
      'search_page_detected': 'navigate',
      'job_page_detected': 'navigate'
    };

    return mapping[trigger] || null;
  }

  private pushState(state: PageState, snapshot: PageSnapshot, memory: SessionMemory): void {
    const previous = this.history[this.history.length - 1] || null;

    const context: StateContext = {
      currentState: state,
      previousState: previous ? previous.currentState : null,
      confidence: this.computeConfidence(snapshot),
      signals: [],
      timestamp: Date.now()
    };

    this.history.push(context);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  private computeConfidence(snapshot: PageSnapshot): number {
    if (snapshot.metadata.hasModal) return 0.9;
    if (snapshot.metadata.hasFormFields) return 0.8;
    if (snapshot.metadata.hasAuthWall) return 0.7;
    return 0.6;
  }
}

export function getStateTransitions(state: PageState): StateTransition[] {
  const machine = new StateMachine();
  return machine.getValidTransitions(state);
}