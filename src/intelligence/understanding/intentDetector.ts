import type { IntentDefinition, PositionHints, VisualPattern } from '../models/Candidate';
import type { ElementSnapshot } from '../models/Snapshot';
import { KnowledgeLoader } from '../utils/yamlLoader';
import { bestTextMatch, substringMatch, exactMatch, normalizeText, extractKeywords } from '../utils/textSimilarity';
import { isHighContrast, isLargerThanSiblings, hasIcon } from '../utils/visualUtils';
import { logger } from '../utils/logging';

export interface IntentDetectionResult {
  intents: Array<{
    name: string;
    score: number;
    category: string;
    matchedOn: Array<'text' | 'aria' | 'role' | 'selector' | 'context'>;
  }>;
  bestIntent: string;
  bestScore: number;
  reasoning: string;
}

export class IntentDetector {
  private loader: KnowledgeLoader;

  constructor(loader?: KnowledgeLoader) {
    this.loader = loader || KnowledgeLoader.getInstance();
  }

  private get intents(): IntentDefinition[] {
    return this.mapIntents();
  }

  private mapIntents(): IntentDefinition[] {
    const raw = this.loader.getIntents();
    return raw.map(i => ({
      name: i.name,
      category: i.category,
      synonyms: i.synonyms || [],
      ariaPatterns: (i.selectors?.filter(s => s.includes('[aria-label')).map(s => {
        const match = s.match(/\[aria-label\*?=\s*['"]([^'"]+)['"]\]/);
        return match && match[1] ? match[1] : '';
      }).filter((s): s is string => s !== '') || []),
      typicalRoles: i.typical_roles || [],
      positionHints: this.mapPositionHints(i.typical_position, i.position_hints),
      weights: {
        text: i.weights?.text ?? 0.4,
        aria: i.weights?.aria ?? 0.2,
        role: i.weights?.role ?? 0.15,
        selector: i.weights?.selector ?? 0.1,
        position: i.weights?.position ?? 0.1,
        history: i.weights?.history ?? 0.05,
        visual: i.weights?.visual ?? 0,
        semantic: i.weights?.semantic ?? 0,
        container: i.weights?.container ?? 0,
        ordinal: i.weights?.ordinal ?? 0
      },
      selectors: i.selectors || [],
      visualPatterns: i.visual_patterns?.map(vp => ({
        property: vp.property as VisualPattern['property'],
        expectedValue: vp.expected_value,
        weight: vp.weight
      })) || [],
      subIntents: i.sub_intents ? Object.entries(i.sub_intents).reduce((acc, [key, value]) => {
        acc[key] = {
          ...this.mapIntentFromPartial(value),
          name: key
        };
        return acc;
      }, {} as Record<string, Partial<IntentDefinition>>) : undefined
    }));
  }

  private mapIntentFromPartial(partial: Record<string, any>): Partial<IntentDefinition> {
    return {
      name: partial.name,
      category: partial.category,
      synonyms: partial.synonyms,
      typicalRoles: partial.typical_roles,
      positionHints: this.mapPositionHints(partial.typical_position, partial.position_hints),
      selectors: partial.selectors
    };
  }

  private mapPositionHints(
    typicalPosition?: string,
    hints?: { area?: string; modalFooter?: boolean; modalHeader?: boolean; aboveFold?: boolean; nearHeading?: string; relativeTo?: string }
  ): PositionHints {
    const position = typicalPosition || '';
    const result: PositionHints = {};

    if (hints) {
      if (hints.area) result.area = hints.area;
      result.modalFooter = hints.modalFooter;
      result.modalHeader = hints.modalHeader;
      result.aboveFold = hints.aboveFold;
      if (hints.nearHeading) result.nearHeading = hints.nearHeading;
      if (hints.relativeTo) result.relativeTo = hints.relativeTo;
    }

    if (position.includes('bottom')) result.area = 'bottom';
    if (position.includes('top-left') || position.includes('left')) result.area = result.area || 'left';
    if (position.includes('right')) result.area = result.area || 'right';
    if (position.includes('modal') || position.includes('footer')) result.modalFooter = true;

    return result;
  }

  detect(element: ElementSnapshot): IntentDetectionResult {
    const results: Array<{
      name: string;
      score: number;
      category: string;
      matchedOn: Array<'text' | 'aria' | 'role' | 'selector' | 'context'>;
    }> = [];

    for (const intent of this.intents) {
      const { score, matchedOn } = this.scoreIntent(intent, element);
      if (score > 0) {
        results.push({
          name: intent.name,
          score,
          category: intent.category,
          matchedOn
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    const best = results[0];

    if (!best) {
      return {
        intents: [],
        bestIntent: '',
        bestScore: 0,
        reasoning: 'No intent matched the element'
      };
    }

    const reasoning = `Best intent "${best.name}" (${best.score.toFixed(2)}) matched on: ${best.matchedOn.join(', ')}`;
    logger.debug(reasoning);

    return {
      intents: results,
      bestIntent: best.name,
      bestScore: best.score,
      reasoning
    };
  }

  private scoreIntent(
    intent: IntentDefinition,
    element: ElementSnapshot
  ): { score: number; matchedOn: Array<'text' | 'aria' | 'role' | 'selector' | 'context'> } {
    const matchedOn: Array<'text' | 'aria' | 'role' | 'selector' | 'context'> = [];
    let score = 0;

    const textScore = this.matchText(element, intent);
    if (textScore > 0) {
      score += textScore * (intent.weights.text || 0.4);
      matchedOn.push('text');
    }

    const ariaScore = this.matchAria(element, intent);
    if (ariaScore > 0) {
      score += ariaScore * (intent.weights.aria || 0.2);
      matchedOn.push('aria');
    }

    const roleScore = this.matchRole(element, intent);
    if (roleScore > 0) {
      score += roleScore * (intent.weights.role || 0.15);
      matchedOn.push('role');
    }

    const selectorScore = this.matchSelectors(element, intent);
    if (selectorScore > 0) {
      score += selectorScore * (intent.weights.selector || 0.1);
      matchedOn.push('selector');
    }

    const contextScore = this.matchContext(element, intent);
    if (contextScore > 0) {
      score += contextScore * (intent.weights.position || 0.1);
      matchedOn.push('context');
    }

    return { score: Math.min(score, 1), matchedOn };
  }

  private matchText(element: ElementSnapshot, intent: IntentDefinition): number {
    if (!element.text) return 0;

    const text = normalizeText(element.text);
    const synonyms = intent.synonyms.map(normalizeText).filter(Boolean);

    const exact = exactMatch(text, synonyms);
    if (exact.matched) return 1;

    const substring = substringMatch(text, synonyms);
    if (substring.matched) return 0.9 * substring.score;

    const fuzzy = bestTextMatch(text, synonyms);
    if (fuzzy.matched) return 0.7 * fuzzy.score;

    return 0;
  }

  private matchAria(element: ElementSnapshot, intent: IntentDefinition): number {
    const label = normalizeText(element.ariaLabel || element.accessibleName || '');
    if (!label) return 0;

    const patterns = [...intent.ariaPatterns, ...intent.synonyms].map(normalizeText).filter(Boolean);

    const exact = exactMatch(label, patterns);
    if (exact.matched) return 1;

    const substring = substringMatch(label, patterns);
    if (substring.matched) return 0.9 * substring.score;

    return 0;
  }

  private matchRole(element: ElementSnapshot, intent: IntentDefinition): number {
    if (!intent.typicalRoles.includes(element.ariaRole || element.tagName)) return 0;
    return 1;
  }

  private matchSelectors(element: ElementSnapshot, intent: IntentDefinition): number {
    if (intent.selectors.length === 0) return 0;

    let matched = 0;
    for (const selector of intent.selectors) {
      if (this.selectorMatchesElement(selector, element)) {
        matched++;
      }
    }

    return Math.min(matched / intent.selectors.length, 1);
  }

  private matchContext(element: ElementSnapshot, intent: IntentDefinition): number {
    let score = 0;
    const hints = intent.positionHints;

    if (hints?.modalFooter && element.boundingBox) {
      const box = element.boundingBox;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      if (box.bottom > viewportHeight * 0.6) score += 0.5;
    }

    if (hints?.area) {
      const box = element.boundingBox;
      if (box) {
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

        if (hints.area === 'bottom' && box.top > viewportHeight * 0.6) score += 0.4;
        if (hints.area === 'right' && box.left > viewportWidth * 0.5) score += 0.4;
        if (hints.area === 'left' && box.right < viewportWidth * 0.5) score += 0.4;
      }
    }

    if (hints?.aboveFold && element.boundingBox) {
      if (element.boundingBox.top < window.innerHeight * 0.5) score += 0.2;
    }

    return Math.min(score, 1);
  }

  private selectorMatchesElement(selector: string, element: ElementSnapshot): boolean {
    if (selector.includes('[aria-label')) {
      const match = selector.match(/\[aria-label\*?=\s*['"]([^'"]+)['"]\]/);
      if (match) {
        const expected = (match[1] ?? '').toLowerCase();
        const actual = (element.ariaLabel || '').toLowerCase();
        if (selector.includes('*=') && actual.includes(expected)) return true;
        if (actual === expected) return true;
      }
    }

    if (selector.includes('[type=') && element.tagName === 'input') {
      const match = selector.match(/\[type=['"]([^'"]+)['"]\]/);
      if (match && element.attributes['type'] === match[1]) return true;
    }

    if (selector === 'button.artdeco-button--primary') {
      const classes = element.attributes['class'] || '';
      return element.tagName === 'button' && classes.includes('artdeco-button--primary');
    }

    return false;
  }
}

export function detectElementIntent(element: ElementSnapshot): IntentDetectionResult {
  return new IntentDetector().detect(element);
}

export function getMatchingIntents(element: ElementSnapshot): string[] {
  return new IntentDetector().detect(element).intents.map(i => i.name);
}