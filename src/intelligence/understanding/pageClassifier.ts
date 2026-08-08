import { PageState } from '../models/State';
import type { StateSignal } from '../models/State';
import type { PageSnapshot } from '../models/Snapshot';
import { KnowledgeLoader } from '../utils/yamlLoader';
import type { StateDefinition } from '../utils/yamlLoader';
import type { StateSignal as KnowledgeSignal } from '../utils/yamlLoader';
import { logger } from '../utils/logging';

export interface ClassificationResult {
  state: PageState;
  confidence: number;
  signals: StateSignal[];
  scores: Record<string, number>;
  matchedStateName: string | null;
}

const KNOWN_STATES: PageState[] = Object.values(PageState);

export class PageClassifier {
  private loader: KnowledgeLoader;
  private signalHistory: Array<{ state: PageState; confidence: number; timestamp: number }> = [];

  constructor(loader?: KnowledgeLoader) {
    this.loader = loader || KnowledgeLoader.getInstance();
  }

  classify(snapshot: PageSnapshot): ClassificationResult {
    const knowledgeStates = this.loader.getStates();
    const scores: Record<string, number> = {};
    const signals: StateSignal[] = [];

    for (const stateDef of knowledgeStates) {
      const score = this.scoreState(stateDef, snapshot);
      scores[stateDef.name] = score;

      const stateSignals = stateDef.detection_signals.map(signal => ({
        type: this.mapSignalType(signal.type),
        present: this.evaluateSignal(signal, snapshot),
        details: signal.description
      }));

      if (stateSignals.some(s => s.present)) {
        signals.push(...stateSignals);
      }
    }

    const sortedStates = Object.entries(scores)
      .sort((a, b) => b[1] - a[1])
      .filter(([, score]) => score > 0);

    const matched = sortedStates[0];

    if (!matched) {
      return {
        state: PageState.UNKNOWN,
        confidence: 0,
        signals,
        scores,
        matchedStateName: null
      };
    }

    const state = this.toPageState(matched[0]);
    const confidence = this.normalizeConfidence(matched[1], sortedStates);

    this.signalHistory.push({ state, confidence, timestamp: Date.now() });
    if (this.signalHistory.length > 10) this.signalHistory.shift();

    logger.debug(`Classified page state: ${state} (${confidence.toFixed(2)})`, {
      state: matched[0],
      scores: JSON.stringify(scores)
    });

    return {
      state,
      confidence,
      signals,
      scores,
      matchedStateName: matched[0]
    };
  }

  private scoreState(stateDef: StateDefinition, snapshot: PageSnapshot): number {
    let score = 0;
    const signals = stateDef.detection_signals || [];

    for (const signal of signals) {
      const present = this.evaluateSignal(signal, snapshot);
      if (present) {
        score += signal.weight || 0;
      }
    }

    return Math.min(score, 1);
  }

  private evaluateSignal(signal: KnowledgeSignal, snapshot: PageSnapshot): boolean {
    if (signal.type === 'content_stable') {
      return this.isContentStable();
    }

    if (signal.selector) {
      const found = this.evaluateSelectorSignal(signal.selector, snapshot);
      if (found) return true;
    }

    if (signal.pattern) {
      const pattern = signal.pattern;
      if (pattern.startsWith('/')) {
        const regexStr = pattern.slice(1, pattern.lastIndexOf('/'));
        try {
          const re = new RegExp(regexStr);
          if (re.test(snapshot.url)) return true;
        } catch {
          // invalid regex - fall through
        }
      } else if (snapshot.url.includes(pattern)) {
        return true;
      }
    }

    if (signal.description) {
      return this.evaluateDescriptionSignal(signal.description, snapshot);
    }

    if (signal.type.startsWith('text*=')) {
      return snapshot.visibleText.toLowerCase().includes(signal.type.replace('text*=', '').toLowerCase());
    }

    return false;
  }

  private evaluateSelectorSignal(selector: string, snapshot: PageSnapshot): boolean {
    try {
      const query = document.querySelector(selector);
      if (query) return true;

      const elements = Array.from(document.querySelectorAll(selector));
      return elements.length > 0;
    } catch {
      return false;
    }
  }

  private evaluateDescriptionSignal(description: string, snapshot: PageSnapshot): boolean {
    const textLower = snapshot.visibleText.toLowerCase();

    if (description.includes('form')) {
      return snapshot.metadata.hasFormFields;
    }

    if (description.includes('modal')) {
      return snapshot.metadata.hasModal;
    }

    if (description.includes('job') || description.includes('search')) {
      return snapshot.metadata.hasJobDetails || textLower.includes('job');
    }

    if (description.includes('validation') || description.includes('error')) {
      return snapshot.metadata.hasValidationErrors;
    }

    if (description.includes('auth') || description.includes('login') || description.includes('sign in')) {
      return snapshot.metadata.hasAuthWall;
    }

    if (description.includes('loading') || description.includes('spinner')) {
      return snapshot.metadata.loadingIndicators > 0;
    }

    return false;
  }

  private isContentStable(): boolean {
    if (this.signalHistory.length < 2) return false;
    const recent = this.signalHistory.slice(-3);
    return recent.every(entry => entry.state !== PageState.LOADING);
  }

  private mapSignalType(type: string): StateSignal['type'] {
    const knownTypes: StateSignal['type'][] = [
      'skeleton_loader',
      'aria_busy',
      'progressbar',
      'dialog',
      'form_field',
      'aria_invalid',
      'alert',
      'stepper',
      'url_pattern',
      'content_stable'
    ];
    if (knownTypes.includes(type as StateSignal['type'])) {
      return type as StateSignal['type'];
    }
    return 'content_stable';
  }

  private toPageState(name: string): PageState {
    const normalized = name.toUpperCase();
    if (KNOWN_STATES.includes(normalized as PageState)) {
      return normalized as PageState;
    }
    return PageState.UNKNOWN;
  }

  private normalizeConfidence(score: number, scores: Array<[string, number]>): number {
    if (scores.length === 0) return 0;

    const [top, second] = scores;
    if (!top) return 0;

    const margin = top[1] - (second ? second[1] : 0);

    if (margin >= 0.3) {
      return Math.min(score, 1);
    }

    return Math.min(score * 0.8, 1);
  }

  getHistory(): Array<{ state: PageState; confidence: number; timestamp: number }> {
    return [...this.signalHistory];
  }

  reset(): void {
    this.signalHistory = [];
  }
}

export function classifyPage(snapshot: PageSnapshot): ClassificationResult {
  return new PageClassifier().classify(snapshot);
}