export type {
  IntelligenceProvider,
  ProviderContext,
  ProviderConfig,
  FindResult,
  ProviderType,
} from './base';
export {
  isIntelligenceProvider,
  validateProvider
} from './base';
export { RuleEngineProvider, createRuleEngineProvider } from './ruleEngine';
export type { RuleEngineConfig } from './ruleEngine';
export { scoreElement, computeCandidateScores, weightedConfidence, getCandidateFeatures } from './ruleEngine/scoring';
export type { ScoreContext } from './ruleEngine/scoring';