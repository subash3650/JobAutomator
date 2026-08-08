import yaml from 'js-yaml';
import { getBundledYaml } from './knowledgeBundle';

export interface KnowledgeBase {
  intents: IntentDefinition[];
  buttons: ButtonLabel[];
  buttonRoles: ButtonRole[];
  visualWeightSignals: VisualWeightSignals;
  positionSignals: PositionSignals;
  states: StateDefinition[];
  selectors: SelectorConfig;
  platforms: Record<string, PlatformKnowledge>;
}

export interface IntentDefinition {
  name: string;
  category: string;
  definition: string;
  synonyms: string[];
  typical_roles: string[];
  typical_position?: string;
  context_signals?: string[];
  weights: CandidateScores;
  selectors: string[];
  visual_patterns?: VisualPattern[];
  position_hints?: PositionHints;
  thresholds?: {
    minimum: number;
    preferred: number;
    maximum: number;
  };
  sub_intents?: Record<string, Partial<IntentDefinition>>;
}

export interface IntentThresholds {
  minimum: number;
  preferred: number;
  maximum: number;
}

export interface CandidateScores {
  text: number;
  aria: number;
  role: number;
  selector: number;
  position: number;
  history: number;
  visual?: number;
  semantic?: number;
  container?: number;
  ordinal?: number;
}

export interface VisualPattern {
  property: string;
  expected_value: string;
  weight: number;
}

export interface PositionHints {
  area?: string;
  modalFooter?: boolean;
  modalHeader?: boolean;
  aboveFold?: boolean;
  nearHeading?: string;
  relativeTo?: string;
}

export interface ButtonLabel {
  label: string;
  intent: string;
  button_role: string;
  confidence: string;
  note?: string;
  synonyms?: string[];
}

export interface ButtonRole {
  definition: string;
  typical_intents: string[];
  visual_convention: string;
  detection_signals?: string[];
}

export interface VisualWeightSignals {
  primary: {
    background_color_patterns: string[];
    font_weight: string[];
    border: string;
    fill: string;
  };
  secondary: {
    background_color_patterns: string[];
    border_patterns: string[];
    border_color_patterns: string[];
    fill: string;
  };
  tertiary: {
    background_color_patterns: string[];
    border: string;
    text_decoration: string;
    color_patterns: string[];
  };
  destructive: {
    background_color_patterns: string[];
    color_patterns: string[];
  };
}

export interface PositionSignals {
  ltr_footer: {
    primary_position: string;
    secondary_position: string;
    tertiary_position: string;
  };
  modal_footer: {
    primary_position: string;
    dismiss_position: string;
  };
  card_action: {
    primary_position: string;
  };
  stepper: {
    next_position: string;
    back_position: string;
  };
}

export interface StateDefinition {
  name: string;
  description: string;
  detection_signals: StateSignal[];
  valid_transitions: StateTransition[];
}

export interface StateSignal {
  type: string;
  selector?: string;
  pattern?: string;
  description?: string;
  weight: number;
}

export interface StateTransition {
  to: string;
  trigger: string;
  condition?: string;
  min_duration_ms?: number;
}

export interface SelectorConfig {
  generic: GenericSelectors;
  platforms: Record<string, PlatformSelectors>;
}

export interface GenericSelectors {
  button: {
    primary: string[];
    secondary: string[];
    dismiss: string[];
  };
  input: {
    text: string[];
    textarea: string[];
    select: string[];
    radio: string[];
    checkbox: string[];
    file: string[];
  };
  modal: string[];
  stepper: string[];
  error: string[];
  loading: string[];
}

export interface PlatformSelectors {
  button: Record<string, string[]>;
  modal?: Record<string, string[]>;
  stepper?: Record<string, string[]>;
  job_card?: string[];
  search?: Record<string, string[]>;
  easy_apply_indicators?: string[];
  closed_job_indicators?: string[];
  form?: string[];
  external_apply_patterns?: {
    selectors: string[];
    url_indicators: string[];
  };
}

export interface PlatformKnowledge {
  platform: {
    name: string;
    base_urls: string[];
    state_overrides: Record<string, StateOverride>;
    intent_weight_overrides: Record<string, CandidateScores>;
    known_labels: Record<string, string>;
    easy_apply_patterns?: Record<string, string[]>;
    search_patterns?: Record<string, string[]>;
    external_apply_patterns?: {
      selectors: string[];
      url_indicators: string[];
    };
    closed_job_patterns?: {
      selectors: string[];
      text_patterns: string[];
    };
    auth_patterns?: {
      url_patterns: string[];
      selectors: string[];
    };
    visual_patterns?: Record<string, VisualPatternConfig>;
  };
}

export interface StateOverride {
  url_patterns?: string[];
  indicators: string[];
  valid_actions: string[];
  sub_states?: string[];
  transitions: StateTransitionConfig[];
}

export interface StateTransitionConfig {
  to: string;
  trigger: string;
  condition?: string;
}

export interface VisualPatternConfig {
  background_color?: string;
  color?: string;
  class_contains?: string[];
  border_color?: string;
  border?: string;
  fill?: string;
  text_decoration?: string;
  color_patterns?: string[];
}

export class KnowledgeLoader {
  private static instance: KnowledgeLoader;
  private knowledge: KnowledgeBase | null = null;

  private constructor() {}

  static getInstance(): KnowledgeLoader {
    if (!KnowledgeLoader.instance) {
      KnowledgeLoader.instance = new KnowledgeLoader();
    }
    return KnowledgeLoader.instance;
  }

  async load(): Promise<KnowledgeBase> {
    if (this.knowledge) {
      return this.knowledge;
    }

    const [
      intents,
      buttons,
      states,
      selectors,
      linkedin
    ] = await Promise.all([
      this.loadYaml<{ intents: Record<string, IntentDefinition> }>('intents.yaml'),
      this.loadYaml<{ button_labels: ButtonLabel[], button_roles: ButtonRole[], visual_weight_signals: VisualWeightSignals, position_signals: PositionSignals }>('buttons.yaml'),
      this.loadYaml<{ states: Record<string, StateDefinition> }>('states.yaml'),
      this.loadYaml<{ selectors: SelectorConfig }>('selectors.yaml'),
      this.loadYaml<PlatformKnowledge>('platforms/linkedin.yaml')
    ]);

    this.knowledge = {
      intents: Object.entries(intents.intents).map(([name, intent]) => ({ ...intent, name })),
      buttons: buttons.button_labels,
      buttonRoles: buttons.button_roles,
      visualWeightSignals: buttons.visual_weight_signals,
      positionSignals: buttons.position_signals,
      states: Object.entries(states.states).map(([name, state]) => ({ ...state, name })),
      selectors: selectors.selectors,
      platforms: {
        linkedin: linkedin
      }
    };

    return this.knowledge;
  }

  private async loadYaml<T>(filePath: string): Promise<T> {
    // YAML is bundled at build time via Vite ?raw imports (see knowledgeBundle.ts).
    // This works in both the browser extension and Node/vitest.
    const bundled = getBundledYaml(filePath);
    if (bundled !== undefined) {
      return this.parseYaml(bundled) as T;
    }

    console.warn(`YAML not bundled: ${filePath}`);
    return {} as T;
  }

  private parseYaml(content: string): any {
    return yaml.load(content);
  }

  getKnowledge(): KnowledgeBase | null {
    return this.knowledge;
  }

  getIntents(): IntentDefinition[] {
    return this.knowledge?.intents || [];
  }

  getIntent(name: string): IntentDefinition | undefined {
    return this.knowledge?.intents.find(i => i.name === name);
  }

  getButtons(): ButtonLabel[] {
    return this.knowledge?.buttons || [];
  }

  getStates(): StateDefinition[] {
    return this.knowledge?.states || [];
  }

  getState(name: string): StateDefinition | undefined {
    return this.knowledge?.states.find(s => s.name === name);
  }

  getSelectors(): SelectorConfig {
    if (!this.knowledge?.selectors) {
      return {
        generic: {
          button: { primary: [], secondary: [], dismiss: [] },
          input: { text: [], textarea: [], select: [], radio: [], checkbox: [], file: [] },
          modal: [],
          stepper: [],
          error: [],
          loading: []
        },
        platforms: {}
      };
    }
    return this.knowledge.selectors;
  }

  getPlatform(platform: string): PlatformKnowledge['platform'] | undefined {
    return this.knowledge?.platforms[platform]?.platform;
  }

  getAllPlatforms(): Record<string, PlatformKnowledge['platform']> {
    const result: Record<string, PlatformKnowledge['platform']> = {};
    for (const [key, value] of Object.entries(this.knowledge?.platforms || {})) {
      result[key] = value.platform;
    }
    return result;
  }
}

// Export singleton instance getter
export const knowledgeLoader = KnowledgeLoader.getInstance();