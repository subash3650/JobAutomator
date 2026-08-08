import type { ElementSnapshot } from '../models/Snapshot';
import type { ScoredCandidate, CandidateFeatures, CandidateScores } from '../models/Candidate';
import { IntentDetector } from '../understanding/intentDetector';
import type { PageSnapshot } from '../models/Snapshot';
import type { SessionMemory } from '../models/Memory';
import { KnowledgeLoader } from '../utils/yamlLoader';
import type { IntentDefinition } from '../utils/yamlLoader';
import { getBestSelector } from './selectorGenerator';
import { SCORING_WEIGHTS } from '../utils/constants';
import { logger } from '../utils/logging';

export interface CandidateBuilderOptions {
  loader?: KnowledgeLoader;
  intentDetector?: IntentDetector;
}

const DEFAULT_FEATURES: CandidateFeatures = {
  textScore: 0,
  ariaScore: 0,
  roleScore: 0,
  selectorScore: 0,
  positionScore: 0,
  historyScore: 0,
  visualScore: 0,
  semanticScore: 0,
  containerScore: 0,
  ordinalScore: 0
};

export class CandidateBuilder {
  private loader: KnowledgeLoader;
  private intentDetector: IntentDetector;

  constructor(options: CandidateBuilderOptions = {}) {
    this.loader = options.loader || KnowledgeLoader.getInstance();
    this.intentDetector = options.intentDetector || new IntentDetector(this.loader);
  }

  buildCandidates(
    intent: string,
    snapshot: PageSnapshot,
    memory: SessionMemory
  ): ScoredCandidate[] {
    const intentDef = this.loader.getIntent(intent);
    const candidates: ScoredCandidate[] = [];

    for (const element of snapshot.elements) {
      if (!element.visible) continue;

      const detection = this.intentDetector.detect(element);
      if (detection.bestIntent !== intent || detection.bestScore < 0.3) continue;

      const features = this.computeFeatures(element, intent, intentDef, memory, snapshot);
      const scores = this.computeScores(features);
      const confidence = this.computeConfidence(scores);

      if (confidence < 0.3) continue;

      candidates.push({
        elementId: element.id,
        intent,
        confidence,
        scores,
        selector: this.generateElementSelector(element),
        reason: this.buildReason(element, intentDef),
        alternativeSelectors: this.generateAlternativeSelectors(element),
        elementSnapshot: element
      });
    }

    candidates.sort((a, b) => b.confidence - a.confidence);

    logger.debug(`Built ${candidates.length} candidates for intent "${intent}"`);

    return candidates;
  }

  private computeFeatures(
    element: ElementSnapshot,
    intent: string,
    intentDef: IntentDefinition | undefined,
    memory: SessionMemory,
    snapshot: PageSnapshot
  ): CandidateFeatures {
    const features: CandidateFeatures = { ...DEFAULT_FEATURES };

    if (!intentDef) return features;

    const weights = intentDef.weights || {};
    const textScore = this.computeTextScore(element, intentDef.synonyms || []);
    const ariaScore = this.computeAriaScore(element, intentDef.synonyms || []);
    const roleScore = this.computeRoleScore(element, intentDef.typical_roles || []);
    const selectorScore = this.computeSelectorScore(element, intentDef.selectors || []);
    const positionScore = this.computePositionScore(element, intentDef.typical_position || '');
    const historyScore = this.computeHistoryScore(element, intent, memory);
    const visualScore = this.computeVisualScore(element);
    const semanticScore = this.computeSemanticScore(element, intentDef);
    const containerScore = this.computeContainerScore(element, snapshot);
    const ordinalScore = this.computeOrdinalScore(element, intent, snapshot);

    return {
      textScore,
      ariaScore,
      roleScore,
      selectorScore,
      positionScore,
      historyScore,
      visualScore,
      semanticScore,
      containerScore,
      ordinalScore
    };
  }

  private computeScores(features: CandidateFeatures): CandidateScores {
    return {
      text: features.textScore,
      aria: features.ariaScore,
      role: features.roleScore,
      selector: features.selectorScore,
      position: features.positionScore,
      history: features.historyScore,
      visual: features.visualScore,
      semantic: features.semanticScore,
      container: features.containerScore,
      ordinal: features.ordinalScore
    };
  }

  private computeConfidence(scores: CandidateScores): number {
    const weights = SCORING_WEIGHTS;
    const confidence =
      scores.text * weights.TEXT +
      scores.aria * weights.ARIA +
      scores.role * weights.ROLE +
      scores.selector * weights.SELECTOR +
      scores.position * weights.POSITION +
      scores.history * weights.HISTORY;

    return Math.min(confidence, 1);
  }

  private computeTextScore(element: ElementSnapshot, synonyms: string[]): number {
    const text = element.text?.toLowerCase() || '';
    if (!text || synonyms.length === 0) return 0;

    let bestScore = 0;
    for (const synonym of synonyms) {
      const needle = synonym.toLowerCase();
      if (text === needle) {
        bestScore = Math.max(bestScore, 1);
      } else if (text.includes(needle)) {
        bestScore = Math.max(bestScore, 0.8);
      } else {
        const words = text.split(/\s+/);
        for (const word of words) {
          if (word === needle) {
            bestScore = Math.max(bestScore, 0.9);
          }
        }
      }
    }

    return bestScore;
  }

  private computeAriaScore(element: ElementSnapshot, synonyms: string[]): number {
    const aria = (element.ariaLabel || element.accessibleName || '').toLowerCase();
    if (!aria || synonyms.length === 0) return 0;

    let bestScore = 0;
    for (const synonym of synonyms) {
      const needle = synonym.toLowerCase();
      if (aria === needle) {
        bestScore = Math.max(bestScore, 1);
      } else if (aria.includes(needle)) {
        bestScore = Math.max(bestScore, 0.85);
      }
    }

    return bestScore;
  }

  private computeRoleScore(element: ElementSnapshot, typicalRoles: string[]): number {
    if (typicalRoles.length === 0) return 0;
    const role = element.ariaRole || element.tagName;
    return typicalRoles.includes(role) ? 1 : 0;
  }

  private computeSelectorScore(element: ElementSnapshot, selectors: string[]): number {
    if (selectors.length === 0) return 0;

    const attributes = element.attributes;
    let matchCount = 0;

    for (const selector of selectors) {
      if (this.selectorMatches(selector, element)) {
        matchCount++;
      }
    }

    return Math.min(matchCount / selectors.length, 1);
  }

  private computePositionScore(element: ElementSnapshot, typicalPosition: string): number {
    if (!typicalPosition || !element.boundingBox) return 0;

    const box = element.boundingBox;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    let score = 0;

    if (typicalPosition.includes('bottom')) {
      if (box.top > viewportHeight * 0.5) score += 0.5;
    }

    if (typicalPosition.includes('right')) {
      if (box.left > viewportWidth * 0.5) score += 0.3;
    }

    if (typicalPosition.includes('left')) {
      if (box.right < viewportWidth * 0.5) score += 0.3;
    }

    if (typicalPosition.includes('footer')) {
      if (box.bottom > viewportHeight * 0.8) score += 0.4;
    }

    if (typicalPosition.includes('top')) {
      if (box.top < viewportHeight * 0.3) score += 0.3;
    }

    return Math.min(score, 1);
  }

  private computeHistoryScore(element: ElementSnapshot, intent: string, memory: SessionMemory): number {
    const knownElement = memory.knownElements.get(`${intent}:${element.id}`);
    if (!knownElement) return 0;

    const totalAttempts = knownElement.successCount + knownElement.failureCount;
    if (totalAttempts === 0) return 0;

    return knownElement.successCount / totalAttempts;
  }

  private computeVisualScore(element: ElementSnapshot): number {
    let score = 0;
    const bg = element.computedStyle?.backgroundColor || '';

    if (bg && bg !== 'rgba(0, 0, 0, 0)') {
      score += 0.3;
      const normalized = bg.toLowerCase();
      if (normalized.includes('rgb') && this.isBlueish(normalized)) score += 0.2;
    }

    const fontWeight = element.computedStyle?.fontWeight || '';
    if (['600', '700', 'bold'].includes(fontWeight)) score += 0.2;

    if (element.boundingBox && element.boundingBox.width > 80) score += 0.2;

    return Math.min(score, 1);
  }

  private computeSemanticScore(element: ElementSnapshot, intentDef: IntentDefinition | undefined): number {
    const contextSignals = intentDef?.context_signals || [];
    if (contextSignals.length === 0) return 0;

    let score = 0;
    const text = (element.text + ' ' + element.ariaLabel).toLowerCase();

    if (contextSignals.some(s => s.includes('stepper') || s.includes('progress'))) {
      const nearest = element.parentId;
      if (nearest) score += 0.3;
    }

    if (contextSignals.some(s => s.includes('primary'))) {
      const bg = element.computedStyle?.backgroundColor || '';
      if (bg && bg !== 'rgba(0, 0, 0, 0)') score += 0.4;
    }

    if (text.includes('continue') || text.includes('next')) score += 0.2;

    return Math.min(score, 1);
  }

  private computeContainerScore(element: ElementSnapshot, snapshot: PageSnapshot): number {
    const parentId = element.parentId;
    if (!parentId) return 0;

    const parent = snapshot.elements.find(e => e.id === parentId);
    if (!parent) return 0;

    if (parent.tagName === 'form') return 1;
    if (parent.tagName === 'div' && (parent.attributes['class'] || '').includes('actions')) return 0.8;
    if (parent.tagName === 'div' && (parent.attributes['class'] || '').includes('footer')) return 0.6;

    return 0.3;
  }

  private computeOrdinalScore(element: ElementSnapshot, intent: string, snapshot: PageSnapshot): number {
    const sameType = snapshot.elements.filter(e =>
      e.visible &&
      e.tagName === element.tagName &&
      e.ariaRole === element.ariaRole
    );

    if (sameType.length <= 1) return 0.5;

    const index = sameType.findIndex(e => e.id === element.id);
    if (index === -1) return 0;

    const isFirst = index === 0;
    const isLast = index === sameType.length - 1;

    if (isFirst) return 0.6;
    if (isLast) return 0.4;

    return 0.2;
  }

  private selectorMatches(selector: string, element: ElementSnapshot): boolean {
    if (selector.includes('[aria-label')) {
      const match = selector.match(/\[aria-label\*?=\s*['"]([^'"]+)['"]\]/);
      if (match && match[1]) {
        const expected = match[1].toLowerCase();
        const actual = (element.ariaLabel || '').toLowerCase();
        if (selector.includes('*=') && actual.includes(expected)) return true;
        if (actual === expected) return true;
      }
    }

    if (selector === 'button.artdeco-button--primary') {
      const classes = element.attributes['class'] || '';
      return element.tagName === 'button' && classes.includes('artdeco-button--primary');
    }

    if (selector.startsWith('button[type=')) {
      const typeMatch = selector.match(/\[type=['"]([^'"]+)['"]\]/);
      return element.tagName === 'button' && element.attributes['type'] === typeMatch?.[1];
    }

    return false;
  }

  private generateElementSelector(element: ElementSnapshot): string {
    return getBestSelector(element);
  }

  private generateAlternativeSelectors(element: ElementSnapshot): string[] {
    const selectors: string[] = [];

    if (element.ariaLabel) {
      selectors.push(`[aria-label="${element.ariaLabel}"]`);
    }

    if (element.attributes['data-test-id']) {
      selectors.push(`[data-test-id="${element.attributes['data-test-id']}"]`);
    }

    if (element.attributes['id']) {
      selectors.push(`#${element.attributes['id']}`);
    }

    if (element.text) {
      const escaped = element.text.replace(/"/g, '\\"');
      selectors.push(`button:has-text("${escaped}")`);
    }

    return selectors;
  }

  private buildReason(element: ElementSnapshot, intentDef: IntentDefinition | undefined): string {
    const parts: string[] = [];

    if (element.text) parts.push(`text="${element.text}"`);
    if (element.ariaLabel) parts.push(`aria-label="${element.ariaLabel}"`);
    if (element.ariaRole) parts.push(`role=${element.ariaRole}`);

    const bg = element.computedStyle?.backgroundColor || '';
    if (bg && bg !== 'rgba(0, 0, 0, 0)') parts.push(`visual:${bg}`);

    return parts.length > 0 ? `Matched by ${parts.join(', ')}` : 'Matched';
  }

  private isBlueish(color: string): boolean {
    const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return false;
    const b = Number(match[3]);
    const r = Number(match[1]);
    return b > r && b > 150;
  }
}

export function buildCandidates(
  intent: string,
  snapshot: PageSnapshot,
  memory: SessionMemory
): ScoredCandidate[] {
  return new CandidateBuilder().buildCandidates(intent, snapshot, memory);
}