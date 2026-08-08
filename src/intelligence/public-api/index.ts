import { IntelligenceEngine, createEngine } from './engine';
import type { IntelligenceEngineOptions, NextActionDecision } from './engine';
import type { PageSnapshot } from '../models/Snapshot';
import type { ActionDecision, ActionResult, FindOptions, ClickOptions, FillOptions, SelectOptions, UploadOptions, VerifyOptions, IntentResult } from '../models/Decision';
import type { Goal } from '../models/Goal';
import type { InspectionData, InspectionOptions } from '../models/Inspection';
import type { ReplayRecord, ReplayResult, ReplayOptions } from '../models/Replay';

let defaultEngine: IntelligenceEngine | null = null;

export function getEngine(): IntelligenceEngine {
  if (!defaultEngine) {
    defaultEngine = createEngine();
  }
  return defaultEngine;
}

export function configureEngine(options: IntelligenceEngineOptions): IntelligenceEngine {
  defaultEngine = createEngine(options);
  return defaultEngine;
}

export function snapshot(): PageSnapshot {
  return getEngine().snapshot();
}

export async function snapshotAsync(): Promise<PageSnapshot> {
  return getEngine().snapshotAsync();
}

export function find(intent: string, options?: FindOptions): ActionDecision {
  return getEngine().find(intent, options);
}

export async function findIntent(intent: string, options?: FindOptions): Promise<IntentResult> {
  return getEngine().findIntent(intent, options);
}

export function decideNextAction(snapshot?: PageSnapshot): NextActionDecision {
  return getEngine().decideNextAction(snapshot);
}

export async function click(intent: string, options?: ClickOptions): Promise<ActionResult> {
  return getEngine().click(intent, options || {});
}

export async function fill(intent: string, options: FillOptions): Promise<ActionResult> {
  return getEngine().fill(intent, options);
}

export async function select(intent: string, options: SelectOptions): Promise<ActionResult> {
  return getEngine().select(intent, options);
}

export async function upload(intent: string, options: UploadOptions): Promise<ActionResult> {
  return getEngine().upload(intent, options);
}

export async function verify(intent: string, options?: VerifyOptions): Promise<ActionResult> {
  return getEngine().verify(intent, options);
}

export function plan(goal: Goal) {
  return getEngine().plan(goal);
}

export async function executeGoal(goal: Goal) {
  return getEngine().executeGoal(goal);
}

export async function recover(failure: Parameters<IntelligenceEngine['recover']>[0]) {
  return getEngine().recover(failure);
}

export async function inspect(options: InspectionOptions): Promise<InspectionData> {
  return getEngine().inspect(options);
}

export async function recordReplay(record: ReplayRecord): Promise<ReplayRecord> {
  return getEngine().recordReplay(record);
}

export async function replay(recordId: string, options?: ReplayOptions): Promise<ReplayResult> {
  return getEngine().replay(recordId, options);
}

export {
  IntelligenceEngine,
  createEngine
} from './engine';
export type { IntelligenceEngineOptions, NextActionDecision } from './engine';

export type * from '../models/types';
export * from '../providers/index';

export const Intelligence = {
  engine: getEngine,
  configure: configureEngine,
  snapshot,
  snapshotAsync,
  find,
  findIntent,
  decideNextAction,
  click,
  fill,
  select,
  upload,
  verify,
  plan,
  executeGoal,
  recover,
  inspect,
  recordReplay,
  replay,
  getEngine,
  createEngine
};

export default Intelligence;