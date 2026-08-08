export type { StateContext, StateSignal, StateTransition } from './State';
export { PageState, STATE_TRANSITIONS } from './State';

export type { GoalContext, Plan, PlanStep, PlanResult } from './Goal';
export { Goal, GoalStatus } from './Goal';

export type {
  SessionMemory,
  ActionRecord,
  StateRecord,
  DecisionRecord,
  KnownElement,
  JobContext,
  SessionMemorySnapshot as MemorySnapshot
} from './Memory';

export type {
  PageSnapshot,
  ElementSnapshot,
  BoundingBox,
  ComputedStyleInfo,
  ViewportInfo,
  PageMetadata
} from './Snapshot';

export type {
  ScoredCandidate,
  CandidateScores,
  CandidateFeatures,
  IntentDefinition,
  PositionHints,
  VisualPattern,
  RankedCandidates
} from './Candidate';

export type {
  ActionDecision,
  ActionResult,
  IntentResult,
  VerificationResult,
  FindOptions,
  ClickOptions,
  FillOptions,
  SelectOptions,
  UploadOptions,
  VerifyOptions
} from './Decision';

export type {
  RecoveryPolicy,
  FailureTrigger,
  FailureContext,
  RecoveryStep,
  RecoveryResult,
  RecoveryPolicyConfig,
  RecoveryStepConfig
} from './Recovery';

export type {
  LearningRecord,
  LearningContext,
  LearningBoost,
  LearningStore,
  ScorerConfig,
  SessionMemorySnapshot as LearningMemorySnapshot
} from './Learning';

export type {
  InspectionData,
  InspectedCandidate,
  InspectionOptions,
  InspectionFormatter
} from './Inspection';

export type {
  ReplayRecord,
  ReplaySnapshot,
  ReplayElement,
  ReplayAction,
  ReplayMetadata,
  ReplayOptions,
  ReplayResult
} from './Replay';