import type {
  AgentProgress,
  AgentResultEntry,
  AgentStageEntry,
  BrowserState,
  QueueItem,
  QueueStats,
} from '@/src/shared/types';
import type { AgentStateReply, RuntimeEvent } from '@/src/messages/protocol';

export type {
  BrowserState,
  QueueItem,
  QueueStats,
  AgentProgress,
  AgentResultEntry,
  AgentStageEntry,
  AgentPhase,
  AgentStage,
  LogEntry,
  LogLevel,
  RunSession,
  RunStats,
  TimelineEntry,
  ApplicationRecord,
  Profile,
  Templates,
  ResumeMeta,
  AppConfig,
  AgentConfig,
  PlatformId,
} from '@/src/shared/types';
export type { FeatureFlags } from '@/src/core/config';
export type { AgentStateReply, RuntimeEvent } from '@/src/messages/protocol';

export type StreamEvent =
  | { kind: 'status'; state: BrowserState; queue: QueueStats; currentJob: QueueItem | null }
  | { kind: 'stage'; entry: AgentStageEntry }
  | { kind: 'result'; entry: AgentResultEntry }
  | { kind: 'progress'; progress: AgentProgress }
  | { kind: 'event'; event: RuntimeEvent }
  | { kind: 'snapshot'; reply: AgentStateReply };

export type StreamEventKind = StreamEvent['kind'];

export interface AiDecisionRecord {
  ts: number;
  intent: string;
  goal: string | null;
  state: string | null;
  candidates: number;
  decision: 'use-intelligence' | 'fallback';
  topText: string | null;
  topConfidence: number | null;
  reason: string | null;
  fallbackReason: string | null;
  executionTimeMs: number | null;
  knowledgeLoaded: boolean;
  knowledge: string[];
  domSignature: string | null;
  raw: string[];
}

export interface DomSurface {
  url: string | null;
  title: string | null;
  platform: string | null;
  phase: string;
  state: string;
  buttons: import('@/src/shared/types').ApplyCandidate[];
  inputs: string[];
  forms: string[];
  controls: { type: string; count: number }[];
  dialogs: { role: string; label: string; visible: boolean; ariaModal: boolean }[];
  formDetails: { id: string; action: string; method: string; controls: number; types: { type: string; count: number }[] }[];
  domSnapshot: string | null;
  modalOpen: boolean;
  signature: string;
  hash: string;
  snapshotAt: number;
}
