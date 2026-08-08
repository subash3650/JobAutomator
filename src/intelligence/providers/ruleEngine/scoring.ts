import type { CandidateScores, ScoredCandidate, CandidateFeatures } from '../../models/Candidate';
import type { ElementSnapshot } from '../../models/Snapshot';
import type { SessionMemory } from '../../models/Memory';
import { SCORING_WEIGHTS } from '../../utils/constants';
import type { IntentDefinition } from '../../utils/yamlLoader';

export interface ScoreContext {
  intent: string;
  intentDef: IntentDefinition | null;
  memory: SessionMemory;
  platform: string;
}

export function scoreElement(element: ElementSnapshot, context: ScoreContext): ScoredCandidate | null {
  const scores = computeCandidateScores(element, context);

  if (scores.text === 0 && scores.aria === 0 && scores.role === 0) {
    return null;
  }

  const confidence = weightedConfidence(scores, context.intentDef);
  if (confidence < 0.3) return null;

  return {
    elementId: element.id,
    intent: context.intent,
    confidence,
    scores,
    selector: buildSelector(element),
    reason: buildReason(element, scores),
    alternativeSelectors: buildAlternativeSelectors(element),
    elementSnapshot: element
  };
}

export function computeCandidateScores(element: ElementSnapshot, context: ScoreContext): CandidateScores {
  const intentDef = context.intentDef;
  const synonyms = intentDef?.synonyms || [];

  return {
    text: scoreText(element, synonyms),
    aria: scoreAria(element, synonyms),
    role: scoreRole(element, intentDef),
    selector: scoreSelector(element, intentDef),
    position: scorePosition(element, intentDef),
    history: scoreHistory(element, context),
    visual: scoreVisual(element),
    semantic: scoreSemantic(element, intentDef),
    container: scoreContainer(element),
    ordinal: scoreOrdinal(element)
  };
}

export function weightedConfidence(scores: CandidateScores, intentDef: IntentDefinition | null): number {
  const intentWeights = intentDef?.weights;
  const w = SCORING_WEIGHTS;

  const confidence =
    scores.text * (intentWeights?.text ?? w.TEXT) +
    scores.aria * (intentWeights?.aria ?? w.ARIA) +
    scores.role * (intentWeights?.role ?? w.ROLE) +
    scores.selector * (intentWeights?.selector ?? w.SELECTOR) +
    scores.position * (intentWeights?.position ?? w.POSITION) +
    scores.history * (intentWeights?.history ?? w.HISTORY) +
    scores.visual * 0.05 +
    scores.semantic * 0.05 +
    scores.container * 0.02 +
    scores.ordinal * 0.02;

  return Math.min(confidence, 1);
}

function scoreText(element: ElementSnapshot, synonyms: string[]): number {
  const text = element.text?.toLowerCase() || '';
  if (!text || synonyms.length === 0) return 0;

  let best = 0;
  for (const synonym of synonyms) {
    const needle = synonym.toLowerCase();
    if (text === needle) best = Math.max(best, 1);
    else if (text.includes(needle)) best = Math.max(best, 0.85);
    else {
      for (const word of text.split(/\s+/)) {
        if (word === needle) best = Math.max(best, 0.9);
      }
    }
  }
  return best;
}

function scoreAria(element: ElementSnapshot, synonyms: string[]): number {
  const aria = (element.ariaLabel || element.accessibleName || '').toLowerCase();
  if (!aria || synonyms.length === 0) return 0;

  let best = 0;
  for (const synonym of synonyms) {
    const needle = synonym.toLowerCase();
    if (aria === needle) best = Math.max(best, 1);
    else if (aria.includes(needle)) best = Math.max(best, 0.85);
  }
  return best;
}

function scoreRole(element: ElementSnapshot, intentDef: IntentDefinition | null): number {
  const roles = intentDef?.typical_roles || [];
  if (roles.length === 0) return 0;
  const role = element.ariaRole || element.tagName;
  return roles.includes(role) ? 1 : 0;
}

function scoreSelector(element: ElementSnapshot, intentDef: IntentDefinition | null): number {
  const selectors = intentDef?.selectors || [];
  if (selectors.length === 0) return 0;

  let matched = 0;
  for (const selector of selectors) {
    if (selectorMatches(selector, element)) matched++;
  }
  return Math.min(matched / selectors.length, 1);
}

function scorePosition(element: ElementSnapshot, intentDef: IntentDefinition | null): number {
  const position = intentDef?.position_hints || {
    area: intentDef?.typical_position
  };
  const box = element.boundingBox;
  if (!position || !box) return 0;

  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  let score = 0;

  if (position.modalFooter && box.bottom > viewportHeight * 0.6) score += 0.5;
  if (position.area === 'bottom' && box.top > viewportHeight * 0.5) score += 0.4;
  if (position.area === 'right' && box.left > viewportWidth * 0.5) score += 0.3;
  if (position.area === 'left' && box.right < viewportWidth * 0.5) score += 0.3;
  if (position.aboveFold && box.top < viewportHeight * 0.5) score += 0.2;

  return Math.min(score, 1);
}

function scoreHistory(element: ElementSnapshot, context: ScoreContext): number {
  const known = context.memory.knownElements.get(`${context.intent}:${element.id}`);
  if (!known) return 0;

  const total = known.successCount + known.failureCount;
  if (total === 0) return 0;

  return known.successCount / total;
}

function scoreVisual(element: ElementSnapshot): number {
  let score = 0;
  const bg = element.computedStyle?.backgroundColor || '';

  if (bg && bg !== 'rgba(0, 0, 0, 0)') {
    score += 0.4;
    if (bg.toLowerCase().includes('rgb') && isBlueish(bg.toLowerCase())) score += 0.2;
  }

  const fontWeight = element.computedStyle?.fontWeight || '';
  if (['600', '700', 'bold'].includes(fontWeight)) score += 0.2;

  if (element.boundingBox && element.boundingBox.width > 80) score += 0.2;

  return Math.min(score, 1);
}

function scoreSemantic(element: ElementSnapshot, intentDef: IntentDefinition | null): number {
  const contextSignals = intentDef?.context_signals || [];
  if (contextSignals.length === 0) return 0;

  let score = 0;
  if (contextSignals.some(s => s.includes('primary'))) {
    const bg = element.computedStyle?.backgroundColor || '';
    if (bg && bg !== 'rgba(0, 0, 0, 0)') score += 0.4;
  }

  const text = (element.text + ' ' + element.ariaLabel).toLowerCase();
  if (text.includes('continue') || text.includes('next')) score += 0.2;

  return Math.min(score, 1);
}

function scoreContainer(element: ElementSnapshot): number {
  const parentClass = element.attributes['class'] || '';
  if (parentClass.includes('form') || parentClass.includes('actions')) return 0.8;
  return 0;
}

function scoreOrdinal(element: ElementSnapshot): number {
  if (!element.boundingBox) return 0;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const top = element.boundingBox.top;

  if (top < viewportHeight * 0.3) return 0.6;
  if (top < viewportHeight * 0.7) return 0.4;
  return 0.2;
}

function selectorMatches(selector: string, element: ElementSnapshot): boolean {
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

  return false;
}

function buildSelector(element: ElementSnapshot): string {
  if (element.attributes['id']) return `#${element.attributes['id']}`;
  if (element.ariaLabel) return `[aria-label="${element.ariaLabel}"]`;
  if (element.attributes['data-test-id']) return `[data-test-id="${element.attributes['data-test-id']}"]`;
  return element.tagName;
}

function buildAlternativeSelectors(element: ElementSnapshot): string[] {
  const selectors: string[] = [];
  if (element.ariaLabel) selectors.push(`[aria-label="${element.ariaLabel}"]`);
  if (element.attributes['data-test-id']) selectors.push(`[data-test-id="${element.attributes['data-test-id']}"]`);
  if (element.attributes['id']) selectors.push(`#${element.attributes['id']}`);
  return selectors;
}

function buildReason(element: ElementSnapshot, scores: CandidateScores): string {
  const parts: string[] = [];
  if (scores.text > 0.5) parts.push('text');
  if (scores.aria > 0.5) parts.push('aria');
  if (scores.role > 0.5) parts.push('role');
  if (scores.selector > 0.5) parts.push('selector');
  if (scores.position > 0.5) parts.push('position');
  return `Matched by ${parts.join(', ') || 'base scoring'}`;
}

function isBlueish(color: string): boolean {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return false;
  const b = Number(match[3]);
  const r = Number(match[1]);
  return b > r && b > 150;
}

export function getCandidateFeatures(scores: CandidateScores): CandidateFeatures {
  return {
    textScore: scores.text,
    ariaScore: scores.aria,
    roleScore: scores.role,
    selectorScore: scores.selector,
    positionScore: scores.position,
    historyScore: scores.history,
    visualScore: scores.visual,
    semanticScore: scores.semantic,
    containerScore: scores.container,
    ordinalScore: scores.ordinal
  };
}