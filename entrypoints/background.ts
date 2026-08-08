import type { ApplicationRecord, AgentProgress, AgentResultEntry, AgentStageEntry, AgentStage, AutofillProgress, BrowserState, FillReport, QueueItem, QueueStats, SessionState, AgentResultStatus } from '@/src/shared/types';
import { createLogger, getLogBuffer, getPersistedLogs, clearLogs, interceptConsoleLogs } from '@/src/core/logger';
import { getFeatureFlags, setFeatureFlags } from '@/src/core/config';
import { saveDebugCapture } from '@/src/core/debug-capture';
import { RunSessionManager, type TimelineInput } from '@/src/core/run-session';
import { Msg, AgentMsg, DashboardMsg, type AgentApplyJobReply, type AgentApplyProgressMessage, type AgentCaptureSnapshotReply, type AgentClickJobCardReply, type AgentCollectReply, type AgentDebugSnapshotReply, type AgentDetectApplyReply, type AgentDomDiagnosticReply, type AgentStageMessage, type AgentStateReply, type AutofillStatusMessage, type ClearSessionMessage, type DashboardEventsReply, type DashboardLogsReply, type DashboardQueueReply, type DashboardRunsReply, type DashboardSaveMessage, type DashboardSaveReply, type DashboardTimelineReply, type DashboardTrackerReply, type DashboardValueReply, type PageDetectedMessage, type PopupStateReply, type RuntimeEvent, type RuntimeEventKind } from '@/src/messages/protocol';
import { loadProfile, saveProfile, loadTemplates, saveTemplates, loadResumeMeta, saveResumeMeta, loadConfig, saveConfig, loadAgentConfig, saveAgentConfig, localStorageKV } from '@/src/storage';
import { addApplication, findApplicationByUrl, getApplications, updateApplicationStatus } from '@/src/core/tracker';
import { saveFailureCapture } from '@/src/core/failure-capture';
import { BrowserController } from '@/src/agent/browser-controller';
import { QueueManager } from '@/src/agent/queue-manager';
import { createChromeWindowDriver } from '@/src/agent/chrome-driver';
import { AgentRuntime, type AgentRuntimeResult } from '@/src/agent/runtime';
import { getActiveTrace } from '@/src/agent/trace-buffer';

const DIAG_BOOT = crypto.randomUUID().slice(0, 8);

console.log("[DIAG] SERVICE WORKER BOOT", DIAG_BOOT);

const logger = createLogger('background');

const agentQueue = new QueueManager(localStorageKV);
const runManager = new RunSessionManager(localStorageKV);

const agentController = new BrowserController({
  driver: createChromeWindowDriver(),
  getState: () => browserState,
  saveState: async (patch) => {
    browserState = { ...browserState, ...patch };
  },
  sendToTab: (tabId, msg) => browser.tabs.sendMessage(tabId, msg as never),
});

let browserState: import('@/src/shared/types').BrowserState = {
  version: 1,
  sessionId: '',
  active: false,
  phase: 'idle',
  windowId: null,
  tabId: null,
  currentUrl: '',
  currentJobId: null,
  resumePoint: '',
  lastHeartbeat: 0,
  startedAt: 0,
  configHash: '',
  lastError: null,
};

let latestAgentProgress: AgentProgress | null = null;
let latestStage: AgentStageEntry | null = null;
let latestResult: AgentResultEntry | null = null;
let latestSuccess: AgentResultEntry | null = null;
let latestFailure: AgentResultEntry | null = null;
let latestSearchPhrase: string | null = null;

type DashboardPortPayload =
  | { kind: 'status'; state: BrowserState; queue: QueueStats; currentJob: QueueItem | null }
  | { kind: 'stage'; entry: AgentStageEntry }
  | { kind: 'result'; entry: AgentResultEntry }
  | { kind: 'progress'; progress: AgentProgress }
  | { kind: 'event'; event: RuntimeEvent };

type DashboardPort = ReturnType<typeof browser.runtime.connect>;

const dashboardPorts = new Set<DashboardPort>();

function broadcastToDashboards(payload: DashboardPortPayload): void {
  for (const port of dashboardPorts) {
    try {
      port.postMessage(payload);
    } catch {
      /* port may have just disconnected */
    }
  }
}

const EVENT_RING_CAP = 500;
const eventRing: RuntimeEvent[] = [];

function emitEvent(partial: Omit<RuntimeEvent, 'id' | 'ts'>): RuntimeEvent {
  const event: RuntimeEvent = { ...partial, id: crypto.randomUUID(), ts: Date.now() };
  eventRing.push(event);
  if (eventRing.length > EVENT_RING_CAP) eventRing.splice(0, eventRing.length - EVENT_RING_CAP);
  broadcastToDashboards({ kind: 'event', event });
  return event;
}

const STAGE_EVENT_LABELS: Partial<Record<AgentStage, { kind: RuntimeEventKind; label: string }>> = {
  'session-started': { kind: 'agent-started', label: 'Agent started' },
  'browser-opened': { kind: 'stage', label: 'Agent window opened' },
  'search-started': { kind: 'stage', label: 'Search started' },
  'search-phrase': { kind: 'stage', label: 'Search phrase' },
  'filters-applied': { kind: 'stage', label: 'Filters applied' },
  'linkedin-opened': { kind: 'stage', label: 'Search page loaded' },
  'jobs-collected': { kind: 'stage', label: 'Jobs collected' },
  'queue-built': { kind: 'stage', label: 'Queue built' },
  'job-selected': { kind: 'job-selected', label: 'Job selected' },
  'job-opened': { kind: 'job-opened', label: 'Job opened' },
  'already-applied-check': { kind: 'stage', label: 'Already-applied check' },
  'job-details-loaded': { kind: 'stage', label: 'Job details loaded' },
  'apply-method-detection': { kind: 'stage', label: 'Detecting apply method' },
  'easy-apply-found': { kind: 'easy-apply-found', label: 'Easy Apply found' },
  'external-apply-found': { kind: 'external-apply-opened', label: 'External apply found' },
  'easy-apply-clicked': { kind: 'easy-apply-opened', label: 'Easy Apply opened' },
  'waiting-for-modal': { kind: 'stage', label: 'Waiting for modal' },
  'modal-opened': { kind: 'modal-opened', label: 'Application modal opened' },
  'current-step': { kind: 'stage', label: 'Step changed' },
  'resume-selection': { kind: 'stage', label: 'Selecting resume' },
  'resume-upload': { kind: 'stage', label: 'Uploading resume' },
  'resume-uploaded': { kind: 'resume-uploaded', label: 'Resume uploaded' },
  'field-detection': { kind: 'stage', label: 'Detecting fields' },
  'fields-filled': { kind: 'fields-filled', label: 'Fields filled' },
  'unknown-fields': { kind: 'stage', label: 'Unknown fields' },
  'click-next': { kind: 'stage', label: 'Next clicked' },
  waiting: { kind: 'stage', label: 'Waiting' },
  'external-link-opened': { kind: 'external-apply-opened', label: 'External apply opened' },
  'website-loaded': { kind: 'website-loaded', label: 'Company site loaded' },
  'universal-form-started': { kind: 'stage', label: 'Form started' },
  'review-reached': { kind: 'review-reached', label: 'Review reached' },
  'submit-button-found': { kind: 'submit-clicked', label: 'Submit button found' },
  submitted: { kind: 'application-submitted', label: 'Application submitted' },
  'application-complete': { kind: 'application-submitted', label: 'Application complete' },
  'tracker-saved': { kind: 'stage', label: 'Tracker updated' },
  'returned-to-queue': { kind: 'stage', label: 'Returned to queue' },
  'returned-to-search': { kind: 'stage', label: 'Returned to search' },
  'queue-empty-error': { kind: 'failed', label: 'Queue empty error' },
  'session-check': { kind: 'stage', label: 'Session check' },
};

function stageEventOf(entry: AgentStageEntry): RuntimeEvent {
  const mapped = STAGE_EVENT_LABELS[entry.stage];
  const p = latestAgentProgress;
  return {
    id: crypto.randomUUID(),
    ts: entry.ts,
    stage: entry.stage,
    kind: mapped?.kind ?? 'stage',
    label: mapped?.label ?? entry.stage.replace(/-/g, ' '),
    detail: entry.detail,
    jobId: p?.jobId,
    company: p?.company,
    role: p?.title,
    url: agentController.getState()?.currentUrl ?? undefined,
  };
}

const RESULT_EVENT_KINDS: Record<AgentResultStatus, RuntimeEventKind> = {
  submitted: 'application-submitted',
  review: 'review-reached',
  skipped: 'skipped',
  failed: 'failed',
  pending: 'skipped',
};

const FIELD_EVENT_LABELS: Partial<Record<RuntimeEventKind, string>> = {
  'question-filled': 'Question filled',
  'dropdown-selected': 'Dropdown selected',
  'radio-selected': 'Radio selected',
  'checkbox-selected': 'Checkbox selected',
  'field-filled': 'Field filled',
  'validation-error': 'Validation error',
};

function fieldEventKind(detail: FillReport['details'][number]): RuntimeEventKind | null {
  if (detail.controlType === 'select') return 'dropdown-selected';
  if (detail.controlType === 'radio') return 'radio-selected';
  if (detail.controlType === 'checkbox') return 'checkbox-selected';
  if (detail.type === 'question') return 'question-filled';
  return 'field-filled';
}

const seenReports = new Set<string>();

function emitFieldEvents(progress: AutofillProgress | undefined): void {
  const report = progress?.report;
  if (!report || !Array.isArray(report.details)) return;
  const sig = `${report.step}:${report.total}:${report.details.map((d) => `${d.label}|${d.type}|${d.controlType ?? ''}|${d.status}`).join(',')}`;
  if (seenReports.has(sig)) return;
  if (seenReports.size > 400) seenReports.clear();
  seenReports.add(sig);
  for (const detail of report.details) {
    if (detail.status === 'error') {
      emitEvent({
        kind: 'validation-error',
        label: 'Validation error',
        detail: `${detail.label} — ${detail.note ?? 'fill failed'}`,
        data: { type: detail.type, controlType: detail.controlType },
      });
    } else if (detail.status === 'filled') {
      const kind = fieldEventKind(detail);
      if (kind) {
        emitEvent({
          kind,
          label: FIELD_EVENT_LABELS[kind] ?? 'Field filled',
          detail: detail.label,
          data: { type: detail.type, controlType: detail.controlType, confidence: detail.confidence, source: detail.note },
        });
      }
    }
  }
}

let intelligenceBaseline = 0;
let intelligenceScanStarted = false;
let intelligenceScanTimer: ReturnType<typeof setInterval> | null = null;

function startIntelligenceScan(): void {
  if (intelligenceScanTimer) return;
  intelligenceScanTimer = setInterval(() => {
    void scanIntelligenceLogs();
  }, 1200);
}

function stopIntelligenceScan(): void {
  if (intelligenceScanTimer) {
    clearInterval(intelligenceScanTimer);
    intelligenceScanTimer = null;
  }
}

async function scanIntelligenceLogs(): Promise<void> {
  if (dashboardPorts.size === 0) return;
  let logs: Array<{ ts: number; source: string; message: string }> = [];
  try {
    logs = await getPersistedLogs();
  } catch {
    return;
  }
  const intel = logs.filter((l) => l.source === 'intelligence' && l.message.includes('[Intelligence]'));
  if (!intelligenceScanStarted) {
    intelligenceBaseline = intel.reduce((max, l) => Math.max(max, l.ts), 0);
    intelligenceScanStarted = true;
    return;
  }
  for (const entry of intel) {
    if (entry.ts <= intelligenceBaseline) continue;
    intelligenceBaseline = entry.ts;
    const isDecision = entry.message.includes('Decision: Use Intelligence');
    const isFallback = entry.message.includes('Legacy selector used') || entry.message.includes('falling back to legacy') || entry.message.includes('Legacy selectors');
    if (!isDecision && !isFallback) continue;
    emitEvent({
      kind: isDecision ? 'ai-decision' : 'legacy-fallback',
      label: isDecision ? 'AI Decision' : 'Legacy fallback',
      detail: entry.message.replace(/^\[Intelligence\]\s*/, '').slice(0, 200),
      data: { source: 'intelligence', raw: entry.message.slice(0, 1000) },
    });
  }
}

function recordContentTimeline(entry: AgentStageEntry): void {
  const p = latestAgentProgress;
  void runManager.addTimeline({
    stage: entry.stage,
    action: entry.detail,
    jobId: p?.jobId,
    company: p?.company,
    role: p?.title,
    platform: p?.platform,
    url: agentController.getState()?.currentUrl || undefined,
  });
}

const agentRuntime = new AgentRuntime({
  controller: agentController,
  queue: agentQueue,
  getConfig: loadAgentConfig,
  collect: async (tabId) => {
    emitEvent({ kind: 'collect-started', label: 'Collect started', url: agentController.getState()?.currentUrl ?? undefined });
    let reply: AgentCollectReply | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const start = Date.now();
        reply = (await browser.tabs.sendMessage(tabId, { type: AgentMsg.Collect })) as AgentCollectReply | undefined;
        const durationMs = Date.now() - start;
        const trace = getActiveTrace();
        trace?.msg('Background', 'Content', 'CollectJobs', reply?.ok ? `${reply.jobs?.length ?? 0} jobs` : reply?.error ?? 'failed', durationMs);
        console.log(`[COLLECT] tab=${tabId} attempt=${attempt + 1}/5 ok=${reply?.ok} jobs=${reply?.jobs?.length ?? 0} error=${reply?.error ?? ''} (${durationMs}ms)`);
        if (reply?.ok) {
          emitEvent({ kind: 'collect-finished', label: 'Collect finished', detail: `${reply.jobs?.length ?? 0} jobs collected`, data: { count: reply.jobs?.length ?? 0 } });
          return { ok: true, jobs: reply.jobs };
        }
      } catch (error) {
        console.log(`[COLLECT] tab=${tabId} attempt=${attempt + 1}/5 sendMessage threw: ${error instanceof Error ? error.message : String(error)} (content script not injected yet)`);
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    console.log(`[COLLECT] tab=${tabId} FAILED after 5 attempts: ${reply?.error ?? 'content script not ready'}`);
    emitEvent({ kind: 'collect-finished', label: 'Collect finished', detail: 'Failed — no reply from page', data: { count: 0 } });
    return { ok: false, error: reply?.error ?? 'Collection failed — content script not ready' };
  },
  processJob: async (tabId, job) => {
    let reply: AgentApplyJobReply | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const start = Date.now();
        reply = (await browser.tabs.sendMessage(tabId, {
          type: AgentMsg.ApplyJob,
          job,
        })) as AgentApplyJobReply | undefined;
        const durationMs = Date.now() - start;
        const trace = getActiveTrace();
        trace?.msg('Background', 'Content', 'ApplyJob', reply?.ok ? reply.result?.outcome.kind ?? 'ok' : reply?.error ?? 'failed', durationMs);
        console.log(`[APPLY] tab=${tabId} attempt=${attempt + 1}/5 job=${job.jobId} ok=${reply?.ok} outcome=${reply?.result?.outcome.kind ?? ''} error=${reply?.error ?? ''} (${durationMs}ms)`);
        if (reply?.ok && reply.result) return reply.result;
        if (reply && !reply.ok) {
          return { outcome: { kind: 'failed', error: reply.error ?? 'Apply failed' }, platform: 'linkedin' };
        }
      } catch (error) {
        console.log(`[APPLY] tab=${tabId} attempt=${attempt + 1}/5 sendMessage threw: ${error instanceof Error ? error.message : String(error)} (content script not injected yet)`);
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    console.log(`[APPLY] tab=${tabId} FAILED after 5 attempts: ${reply?.error ?? 'content script not ready'}`);
    return {
      outcome: { kind: 'failed', error: reply?.error ?? 'Apply failed — content script not ready' },
      platform: 'linkedin',
    };
  },
  recordApplication: async (record: ApplicationRecord) => {
    try {
      await addApplication(record);
    } catch (error) {
      const existing = await findApplicationByUrl(record.url);
      if (existing) {
        await updateApplicationStatus(existing.id, record.status);
      } else {
        logger.warn(`record application failed: ${String(error)}`);
      }
    }
  },
  detectApply: async (tabId, job, timeoutMs) => {
    let reply: AgentDetectApplyReply | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const start = Date.now();
        reply = (await browser.tabs.sendMessage(tabId, {
          type: AgentMsg.DetectApply,
          job,
          timeoutMs,
        })) as AgentDetectApplyReply | undefined;
        const durationMs = Date.now() - start;
        const trace = getActiveTrace();
        trace?.msg('Background', 'Content', 'DetectApply', reply?.ok ? `ready=${reply.ready}` : reply?.error ?? 'failed', durationMs);
        console.log(`[DETECT] tab=${tabId} attempt=${attempt + 1}/5 ok=${reply?.ok} ready=${reply?.ready} method=${reply?.applyMethod ?? ''} error=${reply?.error ?? ''} (${durationMs}ms)`);
        if (reply?.ok) return reply;
      } catch (error) {
        console.log(`[DETECT] tab=${tabId} attempt=${attempt + 1}/5 sendMessage threw: ${error instanceof Error ? error.message : String(error)} (content script not injected yet)`);
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    return null;
  },
  clickJobCard: async (tabId, job) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const start = Date.now();
        const reply = (await browser.tabs.sendMessage(tabId, {
          type: AgentMsg.ClickJobCard,
          jobId: job.jobId,
          url: job.url,
        })) as AgentClickJobCardReply | undefined;
        const durationMs = Date.now() - start;
        console.log(`[CLICK] tab=${tabId} attempt=${attempt + 1}/5 job=${job.jobId} ok=${reply?.ok} clicked=${reply?.clicked} (${durationMs}ms)`);
        if (reply?.ok) return reply.clicked === true;
      } catch (error) {
        console.log(`[CLICK] tab=${tabId} attempt=${attempt + 1}/5 sendMessage threw: ${error instanceof Error ? error.message : String(error)} (content script not injected yet)`);
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    return false;
  },
  captureSnapshot: async (tabId) => {
    try {
      const start = Date.now();
      const reply = (await browser.tabs.sendMessage(tabId, {
        type: AgentMsg.CaptureSnapshot,
      })) as AgentCaptureSnapshotReply | undefined;
      console.log(`[SNAPSHOT] tab=${tabId} ok=${reply?.ok} (${Date.now() - start}ms)`);
      return reply?.ok ? (reply.snapshot ?? null) : null;
    } catch (error) {
      console.log(`[SNAPSHOT] tab=${tabId} sendMessage threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  },
  captureDebugSurface: async (tabId) => {
    try {
      const start = Date.now();
      const reply = (await browser.tabs.sendMessage(tabId, {
        type: AgentMsg.DebugSnapshot,
      })) as AgentDebugSnapshotReply | undefined;
      console.log(`[DEBUGSURF] tab=${tabId} ok=${reply?.ok} buttons=${reply?.buttons?.length ?? 0} inputs=${reply?.inputs?.length ?? 0} forms=${reply?.forms?.length ?? 0} (${Date.now() - start}ms)`);
      if (!reply?.ok) return null;
      return { buttons: reply.buttons ?? [], inputs: reply.inputs ?? [], forms: reply.forms ?? [] };
    } catch (error) {
      console.log(`[DEBUGSURF] tab=${tabId} sendMessage threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  },
  waitForContentReady: async (tabId) => {
    const start = Date.now();
    const timeoutMs = 30000;
    let attempt = 0;
    while (Date.now() - start < timeoutMs) {
      if (agentController.getState()?.active === false) {
        console.log(`[PING] tab=${tabId} aborted because agent is no longer active`);
        return false;
      }
      attempt++;
      try {
        const reply = await browser.tabs.sendMessage(tabId, { type: AgentMsg.Ping }) as { ok?: boolean, readyState?: string, url?: string, bodyExists?: boolean, isLinkedIn?: boolean } | undefined;
        
        if (reply) {
          console.log(`[PING] tab=${tabId} attempt=${attempt} reply=${JSON.stringify(reply)}`);
        }

        if (reply?.ok && reply.bodyExists && reply.isLinkedIn) {
          console.log(`[PING] tab=${tabId} ready after ${attempt} attempts (${Date.now() - start}ms)`);
          return true;
        }
      } catch (error) {
        console.log(`[PING] tab=${tabId} attempt=${attempt} sendMessage error: ${error instanceof Error ? error.message : String(error)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    console.log(`[PING] tab=${tabId} failed to become ready and complete after ${timeoutMs}ms`);
    return false;
  },
  verifySession: async (tabId) => {
    try {
      const start = Date.now();
      const reply = (await browser.tabs.sendMessage(tabId, {
        type: AgentMsg.VerifySession,
      })) as { ok: boolean; loggedIn: boolean; reason: string; url: string; title: string } | undefined;
      const durationMs = Date.now() - start;
      console.log(`[VERIFY] tab=${tabId} ok=${reply?.ok} loggedIn=${reply?.loggedIn} reason=${reply?.reason ?? '(no reply)'} (${durationMs}ms)`);
      if (reply && reply.ok !== undefined) {
        return {
          ok: reply.ok,
          loggedIn: reply.loggedIn,
          reason: reply.reason,
          url: reply.url,
          title: reply.title,
        };
      }
      return { ok: false, loggedIn: false, reason: 'Invalid reply from content script', url: '', title: '' };
    } catch (error) {
      console.log(`[VERIFY] tab=${tabId} sendMessage threw: ${error instanceof Error ? error.message : String(error)} (content script not ready)`);
      return { ok: false, loggedIn: false, reason: 'Content script not ready', url: '', title: '' };
    }
  },
  hasApplication: async (url) => {
    try {
      return (await findApplicationByUrl(url)) != null;
    } catch {
      return false;
    }
  },
  runs: {
    begin: async (config) => {
      const resume = (await loadResumeMeta())?.fileName ?? null;
      const run = await runManager.beginRun(config, resume);
      return run.id;
    },
    end: async (runId, status) => {
      const queueSnapshot = await agentQueue.all();
      await agentQueue.clear();
      await runManager.endRun(runId, status);
      await runManager.recordQueueSnapshot(runId, queueSnapshot);
    },
    recordResult: (runId, status) => runManager.recordResult(runId, status),
    recordQueueSize: (runId, size) => runManager.recordQueueSize(runId, size),
    recordQueueSnapshot: (runId, items) => runManager.recordQueueSnapshot(runId, items),
    addTimeline: (input: TimelineInput) => runManager.addTimeline(input),
  },
  onStage: (entry) => {
    latestStage = entry;
    if (entry.stage === 'search-phrase') latestSearchPhrase = entry.detail ?? latestSearchPhrase;
    broadcastToDashboards({ kind: 'stage', entry });
    emitEvent(stageEventOf(entry));
  },
  onResult: (entry) => {
    latestResult = entry;
    if (entry.status === 'submitted' || entry.status === 'review') {
      latestSuccess = entry;
    } else {
      latestFailure = entry;
    }
    broadcastToDashboards({ kind: 'result', entry });
    emitEvent({
      kind: RESULT_EVENT_KINDS[entry.status] ?? 'skipped',
      label: entry.status === 'submitted' ? 'Application submitted' : entry.status === 'review' ? 'Review reached' : entry.status === 'skipped' ? 'Skipped' : 'Failed',
      detail: entry.reason ?? `${entry.title} @ ${entry.company}`,
      company: entry.company,
      role: entry.title,
      url: entry.url,
      data: entry.status === 'failed' ? { reason: entry.reason } : undefined,
    });
  },
  onEvent: (event) => {
    emitEvent(event);
  },
  onStatus: (payload) => {
    broadcastToDashboards({ kind: 'status', ...payload });
  },
  saveDebugCapture: async (input) => {
    const windowId = agentController.getState()?.windowId ?? null;
    let screenshot: string | null = null;
    if (windowId != null) {
      try {
        screenshot = await agentController.screenshot(windowId);
      } catch {
        screenshot = null;
      }
    }
    if (screenshot) {
      emitEvent({ kind: 'screenshot-taken', label: 'Screenshot taken', detail: input.pageTitle ?? input.url ?? 'debug capture', data: { debug: true } });
    }
    if (input.domSnapshot) {
      emitEvent({ kind: 'dom-snapshot', label: 'DOM snapshot saved', detail: input.pageTitle ?? input.url ?? 'debug capture', data: { bytes: input.domSnapshot.length } });
    }
    try {
      const result = await saveDebugCapture({ ...input, screenshot });
      if (result.error) logger.warn(`debug capture failed: ${result.error}`);
      else if (result.jsonFile) logger.info(`debug capture saved: debug/${result.jsonFile}${result.pngFile ? ` + debug/${result.pngFile}` : ''}`);
    } catch (error) {
      logger.warn(`debug capture failed: ${String(error)}`);
    }
  },
  recordFailure: async (input) => {
    emitEvent({
      kind: 'failed',
      label: 'Failure captured',
      detail: input.error || 'apply failed',
      url: input.url,
      data: { platform: input.platform, captured: true },
    });
    try {
      await saveFailureCapture({
        platform: input.platform,
        url: input.url,
        step: 0,
        status: 'error',
        fieldCount: 0,
        unknownFields: [],
        domSnapshot: input.domSnapshot ?? '',
      });
    } catch (error) {
      logger.warn(`failure capture failed: ${String(error)}`);
    }
  },
  learnAnswer: async (label, answer) => {
    try {
      const { learnAnswer } = await import('@/src/core/ai/vault');
      await learnAnswer(label, answer);
    } catch (err) {
      logger.warn(`learnAnswer failed: ${String(err)}`);
    }
  },
});

const SESSION_KEY = 'sessions';
const inMemory = new Map<number, SessionState>();
let sessionStorageOk = true;

async function loadSessions(): Promise<Map<number, SessionState>> {
  const map = new Map(inMemory);
  if (!sessionStorageOk) return map;
  try {
    const result = await browser.storage.session.get(SESSION_KEY);
    const stored = result[SESSION_KEY] as Record<string, SessionState> | undefined;
    if (stored) {
      for (const [key, value] of Object.entries(stored)) {
        map.set(Number(key), value);
      }
    }
  } catch {
    sessionStorageOk = false;
  }
  return map;
}

async function persistSessions(sessions: Map<number, SessionState>): Promise<void> {
  if (!sessionStorageOk) return;
  try {
    const obj: Record<string, SessionState> = {};
    for (const [key, value] of sessions) obj[String(key)] = value;
    await browser.storage.session.set({ [SESSION_KEY]: obj });
  } catch {
    sessionStorageOk = false;
  }
}

async function getSession(tabId: number): Promise<SessionState | undefined> {
  const sessions = await loadSessions();
  return sessions.get(tabId);
}

async function setSession(tabId: number, patch: Partial<SessionState>): Promise<SessionState> {
  const sessions = await loadSessions();
  const prev = sessions.get(tabId);
  const next: SessionState = {
    tabId,
    adapterId: patch.adapterId ?? prev?.adapterId ?? null,
    pageType: patch.pageType ?? prev?.pageType ?? 'unknown',
    easyApplyOpen: patch.easyApplyOpen ?? prev?.easyApplyOpen ?? false,
    job: patch.job ?? prev?.job ?? null,
    status: patch.status ?? prev?.status ?? 'idle',
    progress: patch.progress ?? prev?.progress,
    updatedAt: Date.now(),
  };
  sessions.set(tabId, next);
  await persistSessions(sessions);
  return next;
}

async function clearSession(tabId: number): Promise<void> {
  const sessions = await loadSessions();
  sessions.delete(tabId);
  await persistSessions(sessions);
  void setBadge(tabId, false);
}

async function setBadge(tabId: number, active: boolean): Promise<void> {
  try {
    await browser.action.setBadgeText({ tabId, text: active ? 'EA' : '' });
    if (active) await browser.action.setBadgeBackgroundColor({ tabId, color: '#0a66c2' });
  } catch (error) {
    logger.warn(`badge update failed: ${String(error)}`);
  }
}

async function setBadgeForStatus(tabId: number, status: string): Promise<void> {
  const map: Record<string, string> = { paused: 'P', review: 'R', error: '!', done: '✓' };
  const text = map[status] ?? '';
  try {
    await browser.action.setBadgeText({ tabId, text });
    if (text) await browser.action.setBadgeBackgroundColor({ tabId, color: '#0a66c2' });
  } catch (error) {
    logger.warn(`badge update failed: ${String(error)}`);
  }
}

async function handleGetPopupState(): Promise<PopupStateReply> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return { ok: false, error: 'No active tab' };
  }
  const [session, profile, templates, resumeMeta, applications] = await Promise.all([
    getSession(tab.id),
    loadProfile(),
    loadTemplates(),
    loadResumeMeta(),
    getApplications(),
  ]);
  return {
    ok: true,
    state: {
      session: session ?? null,
      profileReady: !!profile.email && !!profile.firstName,
      templatesReady: Object.keys(templates).length > 0,
      resumeReady: !!resumeMeta?.fileName,
      trackerCount: applications.length,
    },
  };
}

async function resolveAgentState(): Promise<AgentStateReply> {
  const [queue, currentJob, items, run, debugEnabled] = await Promise.all([
    agentQueue.stats(),
    agentQueue.resumeableState(),
    agentQueue.all(),
    runManager.getActiveRun(),
    runManager.isDebugEnabled(),
  ]);
  const skipped = items.filter((i) => i.status === 'skipped');
  const lastSkipped = skipped.length ? skipped[skipped.length - 1] : null;
  const state = agentController.getState() ?? undefined;
  const queuePosition = queue.running > 0 ? queue.completed + queue.skipped + queue.failed + 1 : queue.completed + queue.skipped + queue.failed;
  return {
    ok: true,
    state,
    queue,
    currentJob,
    progress: latestAgentProgress,
    lastSkipped,
    lastResult: latestResult,
    stage: latestStage,
    run,
    debug: {
      enabled: debugEnabled,
      searchPhrase: latestSearchPhrase,
      elapsedMs: run ? Date.now() - run.startedAt : 0,
      queuePosition,
      lastSuccess: latestSuccess,
      lastFailure: latestFailure,
    },
  };
}

function pushDashboardValueReply<T>(value: T | null): DashboardValueReply<T> {
  return { ok: true, value };
}

function handleDashboardMessage(message: DashboardSaveMessage): Promise<DashboardSaveReply> {
  switch (message.type) {
    case DashboardMsg.SaveProfile:
      return saveProfile(message.value).then(() => ({ ok: true })).catch((error) => ({ ok: false, error: String(error) }));
    case DashboardMsg.SaveTemplates:
      return saveTemplates(message.value).then(() => ({ ok: true })).catch((error) => ({ ok: false, error: String(error) }));
    case DashboardMsg.SaveConfig:
      return saveConfig(message.value).then(() => ({ ok: true })).catch((error) => ({ ok: false, error: String(error) }));
    case DashboardMsg.SaveAgentConfig:
      return saveAgentConfig(message.value).then(() => ({ ok: true })).catch((error) => ({ ok: false, error: String(error) }));
    case DashboardMsg.SetFeatureFlags:
      setFeatureFlags(message.value);
      return Promise.resolve({ ok: true });
  }
}

export default defineBackground(() => {
  interceptConsoleLogs('background');
  
  if (import.meta.env.DEV) {
    interceptConsoleLogs('background-dev');
  }

  logger.info('background ready');
  void loadSessions();
  void runManager.prune();

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    
    if (!message || typeof message !== 'object' || !('type' in message)) return;

    const type = (message as { type: string }).type;
    if (type !== 'AGENT_GET_STATE' && type !== 'DASHBOARD_GET_LOGS' && type !== 'DASHBOARD_GET_STATE' && type !== 'DASHBOARD_GET_EVENTS') {
      console.log(`[DIAG] boot=${DIAG_BOOT} message=${type}`, sender?.tab?.id);
    }

    if (type === Msg.PageDetected) {
      const { detection, tabId } = message as PageDetectedMessage;
      const actualTabId = sender.tab?.id ?? tabId;
      if (!actualTabId) return;
      logger.info(`session update tab=${actualTabId}: ${detection?.platform ?? 'none'} / ${detection?.pageType ?? 'unknown'}`);
      void setSession(actualTabId, {
        adapterId: detection?.platform ?? null,
        pageType: detection?.pageType ?? 'unknown',
        easyApplyOpen: detection?.easyApplyOpen ?? false,
        job: detection?.job ?? null,
      }).then((session) => {
        void setBadge(actualTabId, session.easyApplyOpen || session.pageType === 'easy-apply');
      });
    } else if (type === Msg.AutofillStatus) {
      const { status, progress, tabId } = message as AutofillStatusMessage;
      const actualTabId = sender.tab?.id ?? tabId;
      if (!actualTabId) return;
      logger.info(`autofill status tab=${actualTabId}: ${status}`);
      emitFieldEvents(progress);
      void setSession(actualTabId, {
        status,
        progress,
      }).then((session) => {
        if (status === 'filling' && !session.easyApplyOpen) {
          void setBadge(actualTabId, false);
        } else {
          void setBadgeForStatus(actualTabId, status);
        }
      });
    } else if (type === Msg.GetPopupState) {
      return handleGetPopupState() as Promise<PopupStateReply>;
    } else if (type === Msg.ClearSession) {
      const { tabId } = message as ClearSessionMessage;
      void clearSession(tabId);
    } else if (type === AgentMsg.ApplyProgress) {
      const { progress } = message as AgentApplyProgressMessage;
      latestAgentProgress = progress;
      broadcastToDashboards({ kind: 'progress', progress });
    } else if (type === AgentMsg.Stage) {
      const { stage, detail } = message as AgentStageMessage;
      const entry: AgentStageEntry = { stage, detail, ts: Date.now() };
      latestStage = entry;
      recordContentTimeline(entry);
      broadcastToDashboards({ kind: 'stage', entry });
      emitEvent(stageEventOf(entry));
    } else if (type === 'OLLAMA_CHAT') {
      const { messages } = message as unknown as { messages: Array<{ role: string; content: string }> };
      return (async () => {
        try {
          const { askOllama } = await import('@/src/core/ai/ollama-client');
          const result = await askOllama(messages);
          if (result) {
            return { ok: true, data: result };
          }
          return { ok: false, error: 'Ollama returned null or empty response' };
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      })();
    } else if (type === AgentMsg.GetState) {
      return resolveAgentState();
    } else if (type === DashboardMsg.GetLogs) {
      return (async (): Promise<DashboardLogsReply> => {
        const [persisted, ring] = await Promise.all([getPersistedLogs(), Promise.resolve(getLogBuffer())]);
        const merged = [...persisted, ...ring].sort((a, b) => a.ts - b.ts);
        return { ok: true, entries: merged.slice(-50000) };
      })();
    } else if (type === DashboardMsg.ClearLogs) {
      return (async (): Promise<DashboardSaveReply> => {
        await clearLogs();
        return { ok: true };
      })();
    } else if (type === DashboardMsg.GetEvents) {
      return (async (): Promise<DashboardEventsReply> => {
        return { ok: true, events: [...eventRing].reverse() };
      })();
    } else if (type === DashboardMsg.ClearEvents) {
      return (async (): Promise<DashboardSaveReply> => {
        eventRing.length = 0;
        return { ok: true };
      })();
    } else if (type === DashboardMsg.GetQueue) {
      return (async (): Promise<DashboardQueueReply> => ({ ok: true, items: await agentQueue.all() }))();
    } else if (type === DashboardMsg.GetTimeline) {
      return (async (): Promise<DashboardTimelineReply> => ({ ok: true, entries: await runManager.timelineFor() }))();
    } else if (type === DashboardMsg.GetRuns) {
      return (async (): Promise<DashboardRunsReply> => ({ ok: true, runs: await runManager.list() }))();
    } else if (type === DashboardMsg.GetTracker) {
      return (async (): Promise<DashboardTrackerReply> => {
        const records = await getApplications();
        return { ok: true, records: records.sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? '')) };
      })();
    } else if (type === DashboardMsg.GetProfile) {
      return loadProfile().then((value) => pushDashboardValueReply(value)).catch((error) => ({ ok: false, value: null, error: String(error) }));
    } else if (type === DashboardMsg.GetTemplates) {
      return loadTemplates().then((value) => pushDashboardValueReply(value)).catch((error) => ({ ok: false, value: null, error: String(error) }));
    } else if (type === DashboardMsg.GetResumeMeta) {
      return loadResumeMeta().then((value) => pushDashboardValueReply(value)).catch((error) => ({ ok: false, value: null, error: String(error) }));
    } else if (type === DashboardMsg.GetConfig) {
      return loadConfig().then((value) => pushDashboardValueReply(value)).catch((error) => ({ ok: false, value: null, error: String(error) }));
    } else if (type === DashboardMsg.GetAgentConfig) {
      return loadAgentConfig().then((value) => pushDashboardValueReply(value)).catch((error) => ({ ok: false, value: null, error: String(error) }));
    } else if (type === DashboardMsg.GetFeatureFlags) {
      return Promise.resolve(pushDashboardValueReply(getFeatureFlags()));
    } else if (type === DashboardMsg.SaveProfile || type === DashboardMsg.SaveTemplates || type === DashboardMsg.SaveConfig || type === DashboardMsg.SaveAgentConfig || type === DashboardMsg.SetFeatureFlags) {
      return handleDashboardMessage(message as DashboardSaveMessage);
    } else if (type === AgentMsg.Start || type === AgentMsg.Pause || type === AgentMsg.Resume || type === AgentMsg.Stop || type === AgentMsg.ResumeWithAnswers) {
        return (async (): Promise<{ ok: boolean; error?: string }> => {
          if (type === AgentMsg.Start) {
            emitEvent({ kind: 'agent-started', label: 'Agent started' });
            void agentRuntime.start();
            console.log(`[DIAG] START RECEIVED boot=${DIAG_BOOT}`);
            return { ok: true };
          }
          if (type === AgentMsg.Pause) {
            await agentRuntime.pause();
            emitEvent({ kind: 'agent-paused', label: 'Agent paused' });
          } else if (type === AgentMsg.Resume) {
            await agentRuntime.resume();
            emitEvent({ kind: 'agent-resumed', label: 'Agent resumed' });
          } else if (type === AgentMsg.ResumeWithAnswers) {
            const { answers, remember } = message as unknown as { answers: Record<string, string>; remember: Record<string, boolean> };
            await agentRuntime.resumeWithAnswers(answers, remember);
            emitEvent({ kind: 'agent-resumed', label: 'Agent resumed with user answers' });
          } else {
            await agentRuntime.stop();
            emitEvent({ kind: 'agent-stopped', label: 'Agent stopped' });
          }
          return { ok: true };
        })();
      } else if (type === AgentMsg.DomDiagnostic) {
        return (async (): Promise<AgentDomDiagnosticReply> => {
          const { url } = message as unknown as { url?: string };
          let targetTabId = agentController.getState()?.tabId;
          if (!targetTabId && url) {
            const tabs = await browser.tabs.query({ active: true, currentWindow: true });
            targetTabId = tabs[0]?.id ?? null;
          }
          if (!targetTabId) {
            return { ok: false, error: 'No agent tab available for diagnostic' };
          }
          try {
            const reply = await browser.tabs.sendMessage(targetTabId, { type: AgentMsg.DomDiagnostic, url });
            return reply as AgentDomDiagnosticReply;
          } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
          }
        })();
      }
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void clearSession(tabId);
  });

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== 'dashboard') return;
    dashboardPorts.add(port);
    startIntelligenceScan();
    port.onDisconnect.addListener(() => {
      dashboardPorts.delete(port);
      if (dashboardPorts.size === 0) stopIntelligenceScan();
    });
    port.onMessage.addListener((message: unknown) => {
      if (!message || typeof message !== 'object' || !('type' in message)) return;
      const type = (message as { type: string }).type;
      if (type === DashboardMsg.GetState) {
        void resolveAgentState().then((reply) => {
          try {
            port.postMessage({ kind: 'snapshot', reply });
          } catch {
            /* port closed */
          }
        });
      }
    });
  });
});
