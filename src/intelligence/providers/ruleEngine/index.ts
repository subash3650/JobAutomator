export { RuleEngineProvider, createRuleEngineProvider } from './ruleEngine';
export type { RuleEngineConfig } from './ruleEngine';
export {
  scoreElement,
  computeCandidateScores,
  weightedConfidence,
  getCandidateFeatures
} from './scoring';
export type { ScoreContext } from './scoring';