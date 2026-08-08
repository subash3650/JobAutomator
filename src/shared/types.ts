export type PlatformId = 'linkedin' | 'greenhouse' | 'lever' | 'ashby' | 'workday' | 'universal';

export interface ExperienceEntry {
  title: string;
  company: string;
  location?: string;
  startDate: string;
  endDate?: string;
  current?: boolean;
  description: string;
}

export interface EducationEntry {
  school: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
}

export interface Profile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  linkedin: string;
  github: string;
  portfolio: string;
  skills: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  noticePeriod: string;
  salary: string;
  workAuthorization: string;
}

export interface Templates {
  [key: string]: string;
}

export interface QuestionRule {
  keywords: string[];
  template: string;
}

export interface AppConfig {
  autoSubmit: boolean;
  pauseBeforeSubmit: boolean;
  dryRun: boolean;
  verificationMode: boolean;
  timing: {
    fillDelayMs: number;
    nextStepDelayMs: number;
    jitterMs: number;
  };
  enabledPlatforms: PlatformId[];
  questionRules: QuestionRule[];
}

export interface ResumeMeta {
  fileName: string;
  size: number;
  mime: string;
  updatedAt: number;
}

export type ApplicationStatus = 'pending' | 'submitted' | 'error' | 'skipped';

export type ApplyType = 'easy-apply' | 'external';

export interface ApplyCandidate {
  tag: string;
  text: string;
  ariaLabel: string;
  title: string;
  href: string | null;
  className: string;
  visible: boolean;
  disabled: boolean;
}

export type SkipReason =
  | 'already-applied'
  | 'no-apply-button'
  | 'easy-apply-missing'
  | 'external-apply-unsupported'
  | 'application-closed'
  | 'minimum-experience-not-met'
  | 'manual-verification-required'
  | 'navigation-failed'
  | 'platform-disabled'
  | 'apply-type-disabled'
  | 'unknown-error';

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  platform: PlatformId;
  appliedAt: string;
  status: ApplicationStatus;
  url: string;
  notes: string;
  durationMs?: number;
  failureReason?: string;
  applyType?: ApplyType;
  step?: string;
  skipReason?: string;
  attempts?: number;
  screenshot?: string | null;
  reviewReached?: boolean;
  submitted?: boolean;
  runId?: string;
  runDate?: string;
  searchPhrase?: string;
  unknownFields?: string[];
  fieldsFilled?: number;
}

export type PageType = 'unknown' | 'search' | 'job' | 'easy-apply' | 'apply-form';

export interface JobContext {
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
}

export interface AtsDetection {
  platform: PlatformId;
  pageType: PageType;
  job: JobContext | null;
  easyApplyOpen: boolean;
}

export type SessionStatus =
  | 'idle'
  | 'detected'
  | 'filling'
  | 'paused'
  | 'review'
  | 'done'
  | 'error';

export interface SessionState {
  tabId: number;
  adapterId: PlatformId | null;
  pageType: PageType;
  easyApplyOpen: boolean;
  job: JobContext | null;
  status: SessionStatus;
  progress?: AutofillProgress;
  updatedAt: number;
}

export interface PopupState {
  session: SessionState | null;
  profileReady: boolean;
  templatesReady: boolean;
  resumeReady: boolean;
  trackerCount: number;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: number;
  level: LogLevel;
  source: string;
  message: string;
}

export type FieldType =
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'address'
  | 'city'
  | 'state'
  | 'zip'
  | 'linkedin'
  | 'github'
  | 'portfolio'
  | 'resume'
  | 'coverLetter'
  | 'skills'
  | 'company'
  | 'title'
  | 'education'
  | 'noticePeriod'
  | 'salary'
  | 'workAuthorization'
  | 'gender'
  | 'pronouns'
  | 'consent'
  | 'eeo'
  | 'question'
  | 'unknown';

export type FieldFillStatus = 'unfilled' | 'filled' | 'skipped' | 'error';

export interface DetectedField {
  element: Element;
  type: FieldType;
  confidence: number;
  label: string;
  required: boolean;
  fillable: boolean;
  status: FieldFillStatus;
  filledValue?: string;
  vaultAnswer?: string;
  note?: string;
}

export interface DictionaryEntry {
  type: FieldType;
  aliases: string[];
}

export interface FormHints {
  containerSelector?: string;
  nextButtonSelectors?: string[];
  submitButtonSelectors?: string[];
  skipButtonSelectors?: string[];
  applyLinkSelectors?: string[];
}

export interface FillReport {
  step: number;
  total: number;
  filled: number;
  skipped: number;
  errors: number;
  dryRun?: boolean;
  dryRunSummary?: DryRunSummary;
  details: Array<{
    label: string;
    type: FieldType;
    controlType?: string;
    confidence: number;
    status: FieldFillStatus;
    note?: string;
  }>;
}

export interface AutofillProgress {
  status: SessionStatus;
  step: number;
  totalSteps: number;
  platform?: PlatformId;
  stepLabel?: string;
  stepIndex?: number;
  stepTotal?: number;
  fieldsTotal?: number;
  fieldsFilled?: number;
  fieldsMissing?: number;
  fieldsUnknown?: number;
  resumeUploaded?: boolean;
  nextDetected?: boolean;
  reviewDetected?: boolean;
  dryRun?: boolean;
  dryRunSummary?: DryRunSummary;
  report?: FillReport;
  runReport?: RunReport;
}

export type FieldOverrides = Record<string, FieldType>;

export interface ResumeFile {
  name: string;
  mime: string;
  bytes: ArrayBuffer;
}

export interface StepInfo {
  index: number;
  total: number;
  label: string;
}

export interface UnknownFieldRecord {
  id: string;
  label: string;
  placeholder: string;
  name: string;
  url: string;
  platform: PlatformId;
  step: number;
  required: boolean;
  timestamp: number;
}

export interface LearningDbEntry {
  label: string;
  count: number;
  firstSeen: number;
  lastSeen: number;
}

export type LearningDb = Record<string, LearningDbEntry>;

export interface FailureCapture {
  id: string;
  platform: PlatformId;
  url: string;
  step: number;
  status: string;
  fieldCount: number;
  unknownFields: string[];
  domSnapshot: string;
  timestamp: number;
}

export interface DryRunSummary {
  known: number;
  unknown: number;
  requiredUnsupported: number;
}

export interface VerificationInfo {
  platform: PlatformId;
  stepLabel: string;
  fieldsTotal: number;
  fieldsFilled: number;
  fieldsMissing: number;
  fieldsUnknown: number;
  confidence: number;
  dryRun: boolean;
  dryRunSummary?: DryRunSummary;
}

export interface RunTimings {
  scanMs: number;
  detectMs: number;
  fillMs: number;
  resumeMs: number;
  totalMs: number;
}

export type ResumeUploadStatus = 'uploaded' | 'manual' | 'none';

export interface RunReport {
  id: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  platform: PlatformId;
  company: string;
  role: string;
  url: string;
  fieldsFound: number;
  fieldsFilled: number;
  fieldsUnknown: number;
  resumeUpload: ResumeUploadStatus;
  navigationSteps: string[];
  stoppedAt: SessionStatus;
  currentStep: string;
  success: boolean;
  warnings: string[];
  timings: RunTimings;
}

export type AgentPhase =
  | 'idle'
  | 'starting'
  | 'searching'
  | 'collecting'
  | 'deciding'
  | 'navigating'
  | 'applying'
  | 'reviewing'
  | 'submitted'
  | 'done'
  | 'error'
  | 'paused';

export interface AgentSearchPrefs {
  keywords: string[];
  locations: string[];
  experience: string[];
  remote: string[];
  easyApplyOnly: boolean;
  maxJobsToCollect: number;
}

export interface AgentDecisionConfig {
  requiredKeywordHits: number;
  companyBlacklist: string[];
  roleBlacklist: string[];
  maxApplications: number;
}

export interface AgentRetryPolicy {
  maxAttempts: number;
  backoffMs: number;
}

export interface AgentBehaviorConfig {
  autoSubmitEasyApply: boolean;
  autoSubmitExternalApply: boolean;
  pauseAtReview: boolean;
  enableEasyApply: boolean;
  enableExternalApply: boolean;
  enableLinkedIn: boolean;
  enableGreenhouse: boolean;
  enableLever: boolean;
  enableAshby: boolean;
  enableWorkday: boolean;
  enableUniversal: boolean;
  retryPolicy: AgentRetryPolicy;
  collectScreenshots: boolean;
}

export interface AgentConfig {
  search: AgentSearchPrefs;
  decisions: AgentDecisionConfig;
  behavior: AgentBehaviorConfig;
}

export interface BrowserState {
  version: number;
  sessionId: string;
  active: boolean;
  phase: AgentPhase;
  windowId: number | null;
  tabId: number | null;
  currentUrl: string;
  currentJobId: string | null;
  resumePoint: string;
  lastHeartbeat: number;
  startedAt: number;
  configHash: string;
  runId?: string | null;
  lastError: string | null;
}

export interface AgentProgress {
  jobId: string;
  title: string;
  company: string;
  stepLabel: string;
  fieldsFilled: number;
  fieldsTotal: number;
  stepIndex?: number;
  stepTotal?: number;
  status: SessionStatus;
  platform?: PlatformId;
}

export type AgentStage =
  | 'session-started'
  | 'browser-opened'
  | 'linkedin-opened'
  | 'search-started'
  | 'search-phrase'
  | 'filters-applied'
  | 'jobs-collected'
  | 'queue-built'
  | 'job-selected'
  | 'job-opened'
  | 'already-applied-check'
  | 'job-details-loaded'
  | 'apply-method-detection'
  | 'easy-apply-found'
  | 'external-apply-found'
  | 'easy-apply-clicked'
  | 'waiting-for-modal'
  | 'modal-opened'
  | 'current-step'
  | 'resume-selection'
  | 'resume-upload'
  | 'resume-uploaded'
  | 'field-detection'
  | 'fields-filled'
  | 'unknown-fields'
  | 'click-next'
  | 'waiting'
  | 'external-link-opened'
  | 'website-loaded'
  | 'universal-form-started'
  | 'review-reached'
  | 'submit-button-found'
  | 'submitted'
  | 'application-complete'
  | 'tracker-saved'
  | 'returned-to-queue'
  | 'returned-to-search'
  | 'queue-empty-error'
  | 'session-check';

export interface AgentStageEntry {
  stage: AgentStage;
  detail?: string;
  ts: number;
}

export type RunStatus = 'active' | 'completed' | 'aborted' | 'error';

export interface RunConfigSnapshot {
  keywords: string[];
  locations: string[];
  resume: string | null;
  easyApplyOnly: boolean;
  maxJobsToCollect: number;
}

export interface RunStats {
  applied: number;
  skipped: number;
  failed: number;
  review: number;
  processed: number;
  queueTotal: number;
}

export interface RunSession {
  id: string;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  status: RunStatus;
  config: RunConfigSnapshot;
  stats: RunStats;
  queueSnapshot?: QueueItem[];
  archived?: boolean;
  archivedAt?: number;
}

export type TimelineResult = 'success' | 'failure' | 'info';

export interface TimelineDebugCapture {
  screenshot: string | null;
  domSnapshot?: string;
  url: string;
  visibleButtons?: ApplyCandidate[];
  visibleInputs?: string[];
  visibleForms?: string[];
  queueItem?: {
    id: string;
    title: string;
    company: string;
    url: string;
    status: string;
    attempt: number;
  } | null;
  stage?: AgentStage;
  browserState?: { phase: string; currentUrl: string; currentJobId: string | null };
}

export interface TimelineEntry {
  id: string;
  ts: number;
  elapsedMs: number;
  runId: string;
  stage: AgentStage;
  action?: string;
  result: TimelineResult;
  reason?: string;
  jobId?: string;
  company?: string;
  role?: string;
  platform?: PlatformId;
  url?: string;
  durationMs?: number;
  retryCount?: number;
  debug?: TimelineDebugCapture;
}

export interface AgentDebugState {
  enabled: boolean;
  searchPhrase: string | null;
  elapsedMs: number;
  queuePosition: number;
  lastSuccess: AgentResultEntry | null;
  lastFailure: AgentResultEntry | null;
}

export type QueueItemStatus = 'pending' | 'running' | 'paused_manual' | 'completed' | 'skipped' | 'failed' | 'retry';

export interface QueueItem {
  id: string;
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  collectedFromUrl?: string;
  externalApplyUrl?: string;
  easyApply: boolean;
  applyType?: ApplyType;
  skipReason?: SkipReason;
  status: QueueItemStatus;
  attempt: number;
  maxAttempts: number;
  addedAt: number;
  statusChangedAt: number;
  error?: string;
  decision?: { apply: boolean; reasons: string[] };
  applicationId?: string;
  timingsMs?: number;
}

export interface QueueItemInput {
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  collectedFromUrl?: string;
  externalApplyUrl?: string;
  easyApply?: boolean;
  applyType?: ApplyType;
  maxAttempts?: number;
}

export interface PendingField {
  label: string;
  type: string;
  controlType: string;
  elementId?: string;
  options?: string[];
}

export interface PendingAction {
  reason: 'UNKNOWN_FIELD' | 'VALIDATION' | 'UPLOAD_REQUIRED' | 'MANUAL_STEP' | 'CAPTCHA' | 'STUCK_LOOP';
  fields: PendingField[];
  screenshot?: string;
  pageSnapshot?: string;
}

export type ApplyOutcome =
  | { kind: 'skipped'; reason: string }
  | { kind: 'review' }
  | { kind: 'submitted' }
  | { kind: 'pending'; reason: string; unknownFields?: string[]; action?: PendingAction }
  | { kind: 'failed'; error: string };

export interface AgentApplyResult {
  outcome: ApplyOutcome;
  platform: PlatformId;
  runReport?: RunReport;
  externalApplyUrl?: string;
  skipReason?: SkipReason;
  unknownFields?: string[];
  fieldsFilled?: number;
}

export type AgentResultStatus = 'submitted' | 'review' | 'skipped' | 'failed' | 'pending';

export interface AgentResultEntry {
  title: string;
  company: string;
  url: string;
  status: AgentResultStatus;
  reason?: string;
  platform?: PlatformId;
  unknownFields?: string[];
  action?: PendingAction;
  fieldsFilled?: number;
  ts: number;
}

export interface QueueStats {
  pending: number;
  running: number;
  paused_manual: number;
  completed: number;
  skipped: number;
  failed: number;
  retry: number;
  total: number;
}
