import type { IntelligenceProvider, ProviderContext, FindResult } from '../base';
import { KnowledgeLoader } from '../../utils/yamlLoader';
import type { IntentDefinition } from '../../utils/yamlLoader';
import { scoreElement } from './scoring';
import { logger } from '../../utils/logging';

export interface RuleEngineConfig {
  loader?: KnowledgeLoader;
  minConfidence?: number;
  platform?: string;
}

export class RuleEngineProvider implements IntelligenceProvider {
  readonly type = 'rule' as const;
  readonly name = 'rule-engine';

  private loader: KnowledgeLoader;
  private minConfidence: number;

  constructor(config: RuleEngineConfig = {}) {
    this.loader = config.loader || KnowledgeLoader.getInstance();
    this.minConfidence = config.minConfidence || 0.3;
  }

  find(intent: string, context: ProviderContext): FindResult {
    const intentDef = this.getIntentDef(intent, context.platform);
    const candidates: FindResult['candidates'] = [];

    for (const element of context.snapshot.elements) {
      if (!element.visible) continue;

      const scored = scoreElement(element, {
        intent,
        intentDef,
        memory: context.memory,
        platform: context.platform
      });

      if (scored && scored.confidence >= this.minConfidence) {
        candidates.push({
          elementId: scored.elementId,
          intent: scored.intent,
          confidence: scored.confidence,
          selector: scored.selector,
          reason: scored.reason
        });
      }
    }

    candidates.sort((a, b) => b.confidence - a.confidence);

    logger.debug(`RuleEngineProvider.find("${intent}"): ${candidates.length} candidates`);

    return { candidates };
  }

  findBest(intent: string, context: ProviderContext): FindResult['candidates'][0] | null {
    const result = this.find(intent, context);
    return result.candidates[0] || null;
  }

  getSupportedIntents(): string[] {
    return this.loader.getIntents().map(i => i.name);
  }

  isAvailable(): boolean {
    return true;
  }

  private getIntentDef(intent: string, platform: string): IntentDefinition | null {
    const base = this.loader.getIntent(intent);
    if (!base) return null;

    const platformKnowledge = this.loader.getPlatform(platform);
    const overrides = platformKnowledge?.intent_weight_overrides?.[intent];

    if (!overrides) return base;

    return {
      ...base,
      weights: {
        ...base.weights,
        ...overrides
      }
    };
  }
}

export function createRuleEngineProvider(config?: RuleEngineConfig): RuleEngineProvider {
  return new RuleEngineProvider(config);
}