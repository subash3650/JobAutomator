import type {
  AgentApplyResult,
  AgentDebugState,
  AgentProgress,
  AgentResultEntry,
  AgentStage,
  AgentStageEntry,
  ApplyCandidate,
  ApplyType,
  AtsDetection,
  AutofillProgress,
  BrowserState,
  PopupState,
  QueueItem,
  QueueItemInput,
  QueueStats,
  RunSession,
  SessionState,
  SessionStatus,
} from '@/src/shared/types';

export const Msg = {
  PageDetected: 'PAGE_DETECTED',
  GetPopupState: 'GET_POPUP_STATE',
  ClearSession: 'CLEAR_SESSION',
  AutofillStatus: 'AUTOFILL_STATUS',
  StartAutofill: 'START_AUTOFILL',
  PauseAutofill: 'PAUSE_AUTOFILL',
  ResumeAutofill: 'RESUME_AUTOFILL',
  StopAutofill: 'STOP_AUTOFILL',
  ContinueAutofill: 'CONTINUE_AUTOFILL',
  InspectToggle: 'INSPECT_TOGGLE',
  VerificationToggle: 'VERIFICATION_TOGGLE',
} as const;

export const AgentMsg = {
  Start: 'AGENT_START',
  Pause: 'AGENT_PAUSE',
  Resume: 'AGENT_RESUME',
  Stop: 'AGENT_STOP',
  Status: 'AGENT_STATUS',
  GetState: 'AGENT_GET_STATE',
  Collect: 'AGENT_COLLECT',
  ApplyJob: 'AGENT_APPLY_JOB',
  ApplyProgress: 'AGENT_APPLY_PROGRESS',
  CaptureSnapshot: 'AGENT_CAPTURE_SNAPSHOT',
  DetectApply: 'AGENT_DETECT_APPLY',
  ClickJobCard: 'AGENT_CLICK_JOB_CARD',
  Stage: 'AGENT_STAGE',
  DebugSnapshot: 'AGENT_DEBUG_SNAPSHOT',
  DomDiagnostic: 'AGENT_DOM_DIAGNOSTIC',
  VerifySession: 'AGENT_VERIFY_SESSION',
  Ping: 'AGENT_PING',
  ResumeWithAnswers: 'AGENT_RESUME_WITH_ANSWERS',
} as const;

export const DashboardMsg = {
  GetState: 'DASHBOARD_GET_STATE',
  GetLogs: 'DASHBOARD_GET_LOGS',
  ClearLogs: 'DASHBOARD_CLEAR_LOGS',
  GetEvents: 'DASHBOARD_GET_EVENTS',
  ClearEvents: 'DASHBOARD_CLEAR_EVENTS',
  GetQueue: 'DASHBOARD_GET_QUEUE',
  GetTimeline: 'DASHBOARD_GET_TIMELINE',
  GetRuns: 'DASHBOARD_GET_RUNS',
  GetTracker: 'DASHBOARD_GET_TRACKER',
  GetProfile: 'DASHBOARD_GET_PROFILE',
  GetTemplates: 'DASHBOARD_GET_TEMPLATES',
  GetResumeMeta: 'DASHBOARD_GET_RESUME_META',
  GetConfig: 'DASHBOARD_GET_CONFIG',
  GetAgentConfig: 'DASHBOARD_GET_AGENT_CONFIG',
  GetFeatureFlags: 'DASHBOARD_GET_FEATURE_FLAGS',
  SaveProfile: 'DASHBOARD_SAVE_PROFILE',
  SaveTemplates: 'DASHBOARD_SAVE_TEMPLATES',
  SaveConfig: 'DASHBOARD_SAVE_CONFIG',
  SaveAgentConfig: 'DASHBOARD_SAVE_AGENT_CONFIG',
  SetFeatureFlags: 'DASHBOARD_SET_FEATURE_FLAGS',
} as const;

export type MessageType = (typeof Msg)[keyof typeof Msg];

export interface PageDetectedMessage {
  type: typeof Msg.PageDetected;
  tabId: number;
  url: string;
  detection: AtsDetection | null;
}

export interface GetPopupStateMessage {
  type: typeof Msg.GetPopupState;
}

export interface ClearSessionMessage {
  type: typeof Msg.ClearSession;
  tabId: number;
}

export type IncomingMessage = PageDetectedMessage | GetPopupStateMessage | ClearSessionMessage;

export interface PopupStateResponse {
  ok: true;
  state: PopupState;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type PopupStateReply = PopupStateResponse | ErrorResponse;

export interface SessionChange {
  type: 'session-change';
  session: SessionState;
}

export interface SessionCleared {
  type: 'session-cleared';
  tabId: number;
}

export interface AutofillStatusMessage {
  type: typeof Msg.AutofillStatus;
  tabId: number;
  status: SessionStatus;
  progress?: AutofillProgress;
}

export interface AgentStatusMessage {
  type: typeof AgentMsg.Status;
  tabId: number;
  state: BrowserState;
  queue: QueueStats;
  currentJob: QueueItem | null;
}

export interface AgentCollectMessage {
  type: typeof AgentMsg.Collect;
}

export interface AgentCollectReply {
  ok: boolean;
  jobs?: QueueItemInput[];
  error?: string;
}

export interface AgentApplyJobMessage {
  type: typeof AgentMsg.ApplyJob;
  job: QueueItem;
}

export interface AgentApplyJobReply {
  ok: boolean;
  result?: AgentApplyResult;
  error?: string;
}

export interface AgentApplyProgressMessage {
  type: typeof AgentMsg.ApplyProgress;
  progress: AgentProgress;
}

export interface AgentCaptureSnapshotMessage {
  type: typeof AgentMsg.CaptureSnapshot;
}

export interface AgentCaptureSnapshotReply {
  ok: boolean;
  snapshot?: string;
  error?: string;
}

export interface GetAgentStateMessage {
  type: typeof AgentMsg.GetState;
}

export interface AgentStateReply {
  ok: boolean;
  state?: BrowserState;
  queue?: QueueStats;
  currentJob?: QueueItem | null;
  progress?: AgentProgress | null;
  lastSkipped?: QueueItem | null;
  lastResult?: AgentResultEntry | null;
  stage?: AgentStageEntry | null;
  run?: RunSession | null;
  debug?: AgentDebugState;
  error?: string;
}

export interface AgentDebugSnapshotMessage {
  type: typeof AgentMsg.DebugSnapshot;
}

export interface DomDebugControlType {
  type: string;
  count: number;
}

export interface DomDebugDialog {
  role: string;
  label: string;
  visible: boolean;
  ariaModal: boolean;
}

export interface DomDebugForm {
  id: string;
  action: string;
  method: string;
  controls: number;
  types: DomDebugControlType[];
}

export interface AgentDebugSnapshotReply {
  ok: boolean;
  buttons?: ApplyCandidate[];
  inputs?: string[];
  forms?: string[];
  controls?: DomDebugControlType[];
  dialogs?: DomDebugDialog[];
  formDetails?: DomDebugForm[];
  domSnapshot?: string;
  modalOpen?: boolean;
  error?: string;
}

export type ApplyMethod = ApplyType | 'none';

export interface AgentDetectApplyMessage {
  type: typeof AgentMsg.DetectApply;
  job?: QueueItem;
  timeoutMs?: number;
}

export interface AgentDetectApplyReply {
  ok: boolean;
  ready: boolean;
  closed?: boolean;
  applyMethod?: ApplyMethod;
  externalApplyUrl?: string;
  title?: string;
  company?: string;
  confidence?: number;
  detectedButtons?: ApplyCandidate[];
  reason?: string;
  domSnapshot?: string;
  error?: string;
}

export interface AgentClickJobCardMessage {
  type: typeof AgentMsg.ClickJobCard;
  jobId: string;
  url: string;
}

export interface AgentClickJobCardReply {
  ok: boolean;
  clicked?: boolean;
  error?: string;
}

export interface AgentDomDiagnosticMessage {
  type: typeof AgentMsg.DomDiagnostic;
  url?: string;
}

export interface AgentDomDiagnosticReply {
  ok: boolean;
  url?: string;
  cardSelectors?: Record<string, number>;
  titleSelectors?: Record<string, number>;
  companySelectors?: Record<string, number>;
  locationSelectors?: Record<string, number>;
  easyApplyBadgeSelectors?: Record<string, number>;
  totalCardsFound?: number;
  error?: string;
}

export interface AgentVerifySessionMessage {
  type: typeof AgentMsg.VerifySession;
}

export interface AgentVerifySessionReply {
  ok: boolean;
  loggedIn: boolean;
  reason: string;
  url: string;
  title: string;
}

export interface AgentPingMessage {
  type: typeof AgentMsg.Ping;
}

export interface AgentPingReply {
  ok: boolean;
  readyState?: string;
  url?: string;
  bodyExists?: boolean;
  isLinkedIn?: boolean;
}

export interface AgentStageMessage {
  type: typeof AgentMsg.Stage;
  stage: AgentStage;
  detail?: string;
}

export type AgentCommandMessage = {
  type: typeof AgentMsg.Start | typeof AgentMsg.Pause | typeof AgentMsg.Resume | typeof AgentMsg.Stop;
};

export type AutofillCommandMessage = {
  type:
    | typeof Msg.StartAutofill
    | typeof Msg.PauseAutofill
    | typeof Msg.ResumeAutofill
    | typeof Msg.StopAutofill
    | typeof Msg.ContinueAutofill
    | typeof Msg.InspectToggle
    | typeof Msg.VerificationToggle;
};

export interface CommandReply {
  ok: boolean;
  error?: string;
}

export type DashboardCommandMessage = {
  type:
    | typeof DashboardMsg.GetLogs
    | typeof DashboardMsg.ClearLogs
    | typeof DashboardMsg.GetEvents
    | typeof DashboardMsg.ClearEvents
    | typeof DashboardMsg.GetQueue
    | typeof DashboardMsg.GetTimeline
    | typeof DashboardMsg.GetRuns
    | typeof DashboardMsg.GetTracker
    | typeof DashboardMsg.GetProfile
    | typeof DashboardMsg.GetTemplates
    | typeof DashboardMsg.GetResumeMeta
    | typeof DashboardMsg.GetConfig
    | typeof DashboardMsg.GetAgentConfig
    | typeof DashboardMsg.GetFeatureFlags;
};

export type DashboardSaveMessage =
  | { type: typeof DashboardMsg.SaveProfile; value: import('@/src/shared/types').Profile }
  | { type: typeof DashboardMsg.SaveTemplates; value: import('@/src/shared/types').Templates }
  | { type: typeof DashboardMsg.SaveConfig; value: import('@/src/shared/types').AppConfig }
  | { type: typeof DashboardMsg.SaveAgentConfig; value: import('@/src/shared/types').AgentConfig }
  | { type: typeof DashboardMsg.SetFeatureFlags; value: import('@/src/core/config').FeatureFlags };

export interface DashboardLogsReply {
  ok: boolean;
  entries: import('@/src/shared/types').LogEntry[];
  error?: string;
}

export type RuntimeEventKind =
  | 'agent-started'
  | 'agent-stopped'
  | 'agent-paused'
  | 'agent-resumed'
  | 'collect-started'
  | 'collect-finished'
  | 'stage'
  | 'job-selected'
  | 'job-opened'
  | 'easy-apply-found'
  | 'easy-apply-opened'
  | 'modal-opened'
  | 'external-apply-opened'
  | 'website-loaded'
  | 'resume-uploaded'
  | 'fields-filled'
  | 'field-filled'
  | 'question-filled'
  | 'dropdown-selected'
  | 'radio-selected'
  | 'checkbox-selected'
  | 'validation-error'
  | 'review-reached'
  | 'submit-clicked'
  | 'application-submitted'
  | 'retry'
  | 'recovery'
  | 'skipped'
  | 'failed'
  | 'screenshot-taken'
  | 'dom-snapshot'
  | 'ai-decision'
  | 'legacy-fallback';

export interface RuntimeEvent {
  id: string;
  kind: RuntimeEventKind;
  label: string;
  ts: number;
  detail?: string;
  stage?: import('@/src/shared/types').AgentStage;
  jobId?: string;
  company?: string;
  role?: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface DashboardEventsReply {
  ok: boolean;
  events: RuntimeEvent[];
  error?: string;
}

export interface DashboardQueueReply {
  ok: boolean;
  items: import('@/src/shared/types').QueueItem[];
  error?: string;
}

export interface DashboardTimelineReply {
  ok: boolean;
  entries: import('@/src/shared/types').TimelineEntry[];
  error?: string;
}

export interface DashboardRunsReply {
  ok: boolean;
  runs: import('@/src/shared/types').RunSession[];
  error?: string;
}

export interface DashboardTrackerReply {
  ok: boolean;
  records: import('@/src/shared/types').ApplicationRecord[];
  error?: string;
}

export interface DashboardValueReply<T> {
  ok: boolean;
  value: T | null;
  error?: string;
}

export interface DashboardSaveReply {
  ok: boolean;
  error?: string;
}

export interface AgentResumeWithAnswersMessage {
  type: typeof AgentMsg.ResumeWithAnswers;
  answers: Record<string, string>;
  remember: Record<string, boolean>;
}
