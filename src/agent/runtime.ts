import { BrowserController } from './browser-controller';
import { buildSearchUrls } from './linkedin-search';
import { QueueManager } from './queue-manager';
import { createId } from '@/src/core/tracker';
import { createLogger } from '@/src/core/logger';
import { sessionLogger } from '@/src/core/session-logger';
import { SKIP_REASON_LABELS } from '@/src/shared/constants';
import type { DebugCaptureInput } from '@/src/core/debug-capture';
import type { TimelineInput } from '@/src/core/run-session';
import type { AgentDetectApplyReply, RuntimeEvent } from '@/src/messages/protocol';
import { TraceBuffer, beginTrace, persistTrace } from './trace-buffer';
import { verifyLinkedInSession, buildLoggedOutError, isLinkedInUrl } from './session-guard';
import type {
  AgentApplyResult,
  AgentBehaviorConfig,
  AgentConfig,
  AgentResultEntry,
  AgentResultStatus,
  AgentStage,
  AgentStageEntry,
  ApplicationRecord,
  ApplyCandidate,
  ApplyType,
  BrowserState,
  PlatformId,
  PendingAction,
  QueueItem,
  QueueItemInput,
  QueueStats,
  SkipReason,
} from '@/src/shared/types';

const SEARCH_URL_PREFIX = 'https://www.linkedin.com/jobs';
const SEARCH_TIMEOUT_MS = 30000;
const JOB_NAV_DELAY_MS = 1500;
const DETECT_TIMEOUT_MS = 25000;
const DETECT_POLL_INTERVAL_MS = 800;
const RECOVERY_DELAY_MS = 2000;

const runtimeLogger = createLogger('agent-runtime');

export function platformFromUrl(url: string): PlatformId {
  try {
    const host = new URL(url).hostname;
    if (host.includes('linkedin')) return 'linkedin';
    if (host.includes('greenhouse')) return 'greenhouse';
    if (host.includes('lever')) return 'lever';
    if (host.includes('ashby')) return 'ashby';
    if (host.includes('myworkday') || host.includes('workday')) return 'workday';
  } catch {
    /* fall through */
  }
  return 'universal';
}

export function applyTypeOf(item: QueueItem): ApplyType {
  return item.applyType ?? (item.easyApply ? 'easy-apply' : 'external');
}

export interface AgentStatusPayload {
  state: BrowserState;
  queue: QueueStats;
  currentJob: QueueItem | null;
}

export interface AgentFailureInput {
  platform: PlatformId;
  url: string;
  error: string;
  domSnapshot?: string;
  screenshot?: string | null;
}

export interface AgentRuntimeDeps {
  controller: BrowserController;
  queue: QueueManager;
  getConfig(): Promise<AgentConfig>;
  collect(tabId: number): Promise<{ ok: boolean; jobs?: QueueItemInput[]; error?: string }>;
  processJob(tabId: number, job: QueueItem): Promise<AgentApplyResult>;
  detectApply(tabId: number, job: QueueItem, timeoutMs: number): Promise<AgentDetectApplyReply | null>;
  clickJobCard?(tabId: number, job: QueueItem): Promise<boolean>;
  recordApplication(record: ApplicationRecord): Promise<void>;
  hasApplication?(url: string): Promise<boolean>;
  captureSnapshot(tabId: number): Promise<string | null>;
  recordFailure?(input: AgentFailureInput): Promise<void>;
  saveDebugCapture?(input: DebugCaptureInput): Promise<void>;
  captureDebugSurface?(tabId: number): Promise<{ buttons: ApplyCandidate[]; inputs: string[]; forms: string[] } | null>;
  waitForContentReady?(tabId: number): Promise<boolean>;
  verifySession?(tabId: number): Promise<{ ok: boolean; loggedIn: boolean; reason: string; url: string; title: string }>;
  runs?: RunTracking;
  onStatus?(payload: AgentStatusPayload): void;
  onStage?(entry: AgentStageEntry): void;
  onResult?(entry: AgentResultEntry): void;
  onEvent?(event: RuntimeEvent): void;
  learnAnswer?(label: string, answer: string): Promise<void>;
  now?(): number;
  searchTimeoutMs?: number;
  pageLoadTimeoutMs?: number;
  backoffMs?: number;
  jobNavDelayMs?: number;
  detectApplyTimeoutMs?: number;
  detectPollIntervalMs?: number;
  recoveryDelayMs?: number;
  humanDelayMs?: number;
  searchTransitionDelayMs?: number;
}

export interface RunTracking {
  begin(config: AgentConfig): Promise<string | null>;
  end(runId: string, status: 'completed' | 'aborted' | 'error'): Promise<void>;
  recordResult(runId: string, status: AgentResultStatus): Promise<void>;
  recordQueueSize(runId: string, size: number): Promise<void>;
  recordQueueSnapshot(runId: string, items: QueueItem[]): Promise<void>;
  addTimeline(input: TimelineInput): Promise<void>;
}

export interface AgentRuntimeResult {
  ok: boolean;
  error?: string;
}

function freshState(now: number): BrowserState {
  return {
    version: 1,
    sessionId: createId(),
    active: false,
    phase: 'idle',
    windowId: null,
    tabId: null,
    currentUrl: '',
    currentJobId: null,
    resumePoint: '',
    lastHeartbeat: now,
    startedAt: 0,
    configHash: '',
    lastError: null,
  };
}

export class AgentRuntime {
  private active = false;
  private starting = false;
  private paused = false;
  private pauseWaiter: (() => void) | null = null;
  private readonly now: () => number;
  private currentSearchUrl: string | null = null;
  private currentSearchPhrase = '';
  private currentRunId: string | null = null;
  private currentItem: QueueItem | null = null;
  private currentStage: AgentStage | null = null;
  private trace: TraceBuffer | null = null;
  private pendingContext: {
    item: QueueItem;
    result: AgentApplyResult;
    tabId: number;
  } | null = null;

  constructor(private readonly deps: AgentRuntimeDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  private get controller(): BrowserController {
    return this.deps.controller;
  }

  private get traceBuffer(): TraceBuffer {
    if (!this.trace) throw new Error('Trace not initialized');
    return this.trace;
  }

  isActive(): boolean {
    return this.active;
  }

  isPaused(): boolean {
    return this.paused;
  }

  private async patchState(patch: Partial<BrowserState>): Promise<BrowserState> {
    const prev = this.controller.getState() ?? freshState(this.now());
    const next: BrowserState = {
      ...prev,
      sessionId: prev.sessionId || createId(),
      version: 1,
      lastHeartbeat: this.now(),
      ...patch,
    };
    await this.controller.saveState(next);
    return next;
  }

  private async broadcast(): Promise<void> {
    const state = this.controller.getState() ?? freshState(this.now());
    const [queue, currentJob] = await Promise.all([
      this.deps.queue.stats(),
      this.deps.queue.resumeableState(),
    ]);
    this.deps.onStatus?.({ state, queue, currentJob });
  }

  private async waitIfPaused(): Promise<void> {
    while (this.paused && this.active) {
      await new Promise<void>((resolve) => {
        this.pauseWaiter = resolve;
      });
    }
  }

  private async wait(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async verifySession(context: string): Promise<boolean> {
    const tabId = this.controller.getState()?.tabId;
    console.log(`[VERIFY] ${context}: checking session on tab=${tabId}`);
    if (tabId == null) {
      console.log(`[VERIFY] ${context}: FAILED — no agent tab`);
      this.logStageFailed('session-check', 'No agent tab');
      return false;
    }

    if (this.deps.verifySession) {
      const result = await this.deps.verifySession(tabId);
      console.log(`[VERIFY] ${context}: result loggedIn=${result.loggedIn} reason=${result.reason} url=${result.url} title=${result.title}`);
      if (result.loggedIn === false) {
        const error = buildLoggedOutError(context, {
          loggedIn: false,
          reason: result.reason,
          url: result.url,
          title: result.title,
        });
        runtimeLogger.error(error);
        console.log(`[VERIFY] ${context}: NOT LOGGED IN — ${error}`);
        this.logStageFailed('session-check', result.reason);
        await this.patchState({ lastError: error });
        return false;
      }
      console.log(`[VERIFY] ${context}: PASS`);
      return true;
    }

    return true;
  }

  private logStage(stage: AgentStage, detail?: string): void {
    runtimeLogger.info(`stage=${stage}${detail ? ` detail=${detail}` : ''}`);
    this.currentStage = stage;
    this.deps.onStage?.({ stage, detail, ts: this.now() });
    void this.deps.runs?.addTimeline({ stage, action: detail });
  }

  private logStageFailed(stage: AgentStage, reason: string): void {
    runtimeLogger.warn(`stage-failed(${stage}: ${reason})`);
    this.currentStage = stage;
    this.deps.onStage?.({ stage, detail: `failed: ${reason}`, ts: this.now() });
    void this.deps.runs?.addTimeline({ stage, action: `failed: ${reason}`, result: 'failure', reason });
  }

  private emitResult(item: QueueItem, status: AgentResultEntry['status'], reason?: string, unknownFields?: string[], fieldsFilled?: number, action?: PendingAction): void {
    this.deps.onResult?.({
      title: item.title,
      company: item.company,
      url: item.url,
      status,
      reason,
      platform: platformFromUrl(item.url),
      unknownFields,
      action,
      fieldsFilled,
      ts: this.now(),
    });
  }

  async start(): Promise<AgentRuntimeResult> {
    console.log(
  `[DIAG] start() active=${this.active} starting=${this.starting}`
);
    if (this.active || this.starting) return { ok: false, error: 'Agent is already running' };
    this.starting = true;
    try {
    const config = await this.deps.getConfig();
    if (!config.search.keywords.length) {
      return { ok: false, error: 'No search keywords configured' };
    }

    this.currentRunId = this.deps.runs ? (await this.deps.runs.begin(config)) : null;
    await sessionLogger.startNewSession(this.currentRunId ?? undefined);
    this.logStage('session-started', this.currentRunId ? `run ${this.currentRunId}` : undefined);

    this.active = true;
    this.paused = false;
    this.pauseWaiter = null;
    await this.deps.queue.requeueRunningOnRecovery();
    await this.patchState({ active: true, phase: 'starting', startedAt: this.now(), runId: this.currentRunId, lastError: null });
    void this.broadcast();

    try {
      this.trace = beginTrace();
      this.traceBuffer.checkpoint('Agent Started', 'PASS', this.currentRunId ?? undefined);

      const urls = buildSearchUrls(config.search);
      this.traceBuffer.enter('ensureAgentWindow', `url=${urls[0]?.slice(0, 80)}...`);
      const win = await this.controller.ensureAgentWindow(urls[0]);
      const tabId = win.tabId;
      this.traceBuffer.exit('ensureAgentWindow', `windowId=${win.windowId} tabId=${tabId}`);
      console.log(`[STEP] ensureAgentWindow done: windowId=${win.windowId} tabId=${tabId}`);

      if (tabId == null) {
        this.traceBuffer.checkpoint('Window Created', 'FAIL', 'No tab ID');
        const traceResult = this.traceBuffer.getResult();
        this.traceBuffer.fail('Agent window has no tab');
        await persistTrace(traceResult);
        await this.stop();
        await this.patchState({ lastError: 'Agent window has no tab' });
        return { ok: false, error: 'Agent window has no tab' };
      }
      this.traceBuffer.checkpoint('Window Created', 'PASS', `window ${win.windowId}`);
      this.logStage('browser-opened', `window ${win.windowId}`);

      await this.controller.closeOtherLinkedInWindows(win.windowId);
      console.log('[STEP] closeOtherLinkedInWindows done');

      if (this.deps.waitForContentReady) {
        console.log(`[STEP] waiting for content script ready on tab=${tabId}...`);
        this.traceBuffer.enter('waitForContentReady', `tabId=${tabId}`);
        const ready = await this.deps.waitForContentReady(tabId);
        this.traceBuffer.exit('waitForContentReady', `ready=${ready}`);
        if (!ready) {
           console.log('[STEP] waitForContentReady FAILED - timeout');
           await this.stop();
           const traceResult = this.traceBuffer.getResult();
           await persistTrace(traceResult);
           return { ok: false, error: 'Content script failed to initialize' };
        }
        console.log('[STEP] content script is ready');
      }

      const timeout = this.deps.searchTimeoutMs ?? SEARCH_TIMEOUT_MS;
      const filters =
        config.search.experience.length > 0 || config.search.remote.length > 0 || config.search.easyApplyOnly;
      let collectedAny = false;
      let lastError = '';

      for (const url of urls) {
        await this.waitIfPaused();
        if (!this.active) break;

        if (urls.indexOf(url) > 0) {
          await this.controller.searchTransitionDelay();
        }

        if (!await this.verifySession('before search')) {
          console.log('[STEP] verifySession(before search) FAILED — aborting before navigation');
          await this.stop();
          const traceResult = this.traceBuffer.getResult();
          await persistTrace(traceResult);
          return { ok: false, error: this.controller.getState()?.lastError ?? 'AUTH_REQUIRED' };
        }

        const phrase = new URL(url).searchParams.get('keywords') ?? url;
        this.currentSearchPhrase = phrase;
        await this.patchState({ phase: 'searching', tabId, windowId: win.windowId, currentUrl: url });
        void this.broadcast();

        this.currentSearchUrl = url;
        this.logStage('search-started', url);
        this.logStage('search-phrase', phrase);
        if (filters) {
          this.logStage('filters-applied', this.filtersDescription(config));
        }

        this.traceBuffer.enter('navigate', `url=${url.slice(0, 80)}...`);
        await this.controller.navigate(tabId, url);
        this.traceBuffer.exit('navigate');
        console.log(`[STEP] navigate done: ${url.slice(0, 100)}`);

        this.traceBuffer.wait('waitForSearchReady', `prefix=${SEARCH_URL_PREFIX} timeout=${timeout / 1000}s`);
        const navResult = await this.controller.verifyNavigation(tabId, SEARCH_URL_PREFIX, timeout);
        console.log(`[STEP] verifyNavigation done: ok=${navResult.ok} url=${navResult.url.slice(0, 100)} reason=${navResult.reason}`);
        if (!navResult.ok) {
          this.traceBuffer.failed('waitForSearchReady', navResult.reason);
          lastError = navResult.reason;
          runtimeLogger.info(`Navigation failed for ${url}: ${navResult.reason}`);
          continue;
        }
        this.traceBuffer.success('waitForSearchReady');
        this.traceBuffer.checkpoint('Search Loaded', 'PASS', phrase);
        this.logStage('linkedin-opened', url);

        await this.patchState({ phase: 'collecting' });
        void this.broadcast();

        this.traceBuffer.enter('collectJobs', `tabId=${tabId}`);
        const collectStart = Date.now();
        const result = await this.deps.collect(tabId);
        const collectDurationMs = Date.now() - collectStart;
        console.log(`[STEP] collect done: ok=${result.ok} jobs=${result.jobs?.length ?? 0} error=${result.error ?? ''} (${collectDurationMs}ms)`);

        if (!result.ok || !result.jobs || result.jobs.length === 0) {
          this.traceBuffer.failed('collectJobs', result.error ?? '0 jobs parsed');
          this.traceBuffer.checkpoint('Cards Found', 'FAIL', result.error ?? '0 cards');
          lastError = result.error ?? 'No jobs found on this search page';
          runtimeLogger.info(`Query ${url} yielded 0 jobs. Reason: ${lastError}`);
          continue;
        }

        this.traceBuffer.success('collectJobs', `${result.jobs.length} jobs (${collectDurationMs}ms)`);
        this.traceBuffer.checkpoint('Cards Found', 'PASS', `${result.jobs.length} jobs`);

        runtimeLogger.info(`Found ${result.jobs.length} cards for ${phrase}`);
        const beforeEnqueue = (await this.deps.queue.all()).length;

        this.traceBuffer.enter('queue.enqueue', `count=${result.jobs.length}`);
        const enqueueRes = await this.deps.queue.enqueue(result.jobs);
        const afterEnqueue = (await this.deps.queue.all()).length;
        this.traceBuffer.exit('queue.enqueue', `added=${enqueueRes.added} dups=${enqueueRes.duplicates}`);
        console.log(`[STEP] enqueue done: cards=${result.jobs.length} added=${enqueueRes.added} dups=${enqueueRes.duplicates} queue=${afterEnqueue}`);

        runtimeLogger.info(`Enqueue result for ${phrase}: cards_found=${result.jobs.length}, inserted=${enqueueRes.added}, duplicated=${enqueueRes.duplicates}, queue_size_before=${beforeEnqueue}, queue_size_after=${afterEnqueue}`);
        this.logStage('jobs-collected', `${result.jobs.length} jobs (Added: ${enqueueRes.added}, Dups: ${enqueueRes.duplicates})`);
        collectedAny = true;
      }

      if (!collectedAny) {
        this.traceBuffer.checkpoint('Collection', 'FAIL', lastError || 'No jobs collected');
        const traceResult = this.traceBuffer.getResult();
        await persistTrace(traceResult);
        await this.stop();
        await this.patchState({ lastError: lastError || 'No jobs collected' });
        return { ok: false, error: lastError || 'No jobs collected' };
      }

      const queued = await this.deps.queue.all();
      this.traceBuffer.checkpoint('Queue Built', 'PASS', `${queued.length} jobs`);
      this.logStage('queue-built', `${queued.length} jobs`);
      if (this.deps.runs && this.currentRunId) {
        await this.deps.runs.recordQueueSize(this.currentRunId, queued.length);
      }

      runtimeLogger.info(`Queue size before processing: ${queued.length}`);
      this.traceBuffer.enter('processQueue', `queueSize=${queued.length}`);
      console.log(`[STEP] entering processQueue: queue=${queued.length}`);
      await this.processQueue(config);
      this.traceBuffer.exit('processQueue');
      console.log('[STEP] processQueue done');

      const finalQueued = await this.deps.queue.all();
      runtimeLogger.info(`Queue size after processing: ${finalQueued.length}`);
      if (this.deps.runs && this.currentRunId) {
        const finalQueue = await this.deps.queue.all();
        await this.deps.runs.recordQueueSnapshot(this.currentRunId, finalQueue);
      }
      this.active = false;
      this.traceBuffer.checkpoint('Pipeline Completed', 'PASS', `${finalQueued.length} remaining`);
      this.traceBuffer.complete();
      const traceResult = this.traceBuffer.getResult();
      await persistTrace(traceResult);
      await this.patchState({ phase: 'done', active: false, currentJobId: null, lastError: null });
      if (this.deps.runs && this.currentRunId) {
        await this.deps.runs.end(this.currentRunId, 'completed');
      }
      this.currentRunId = null;
      void this.broadcast();
      return { ok: true };
    } catch (error) {
      this.traceBuffer?.fail(error instanceof Error ? error.message : String(error));
      const traceResult = this.traceBuffer?.getResult();
      if (traceResult) await persistTrace(traceResult);
      this.active = false;
      await this.patchState({ phase: 'error', active: false, lastError: error instanceof Error ? error.message : String(error) });
      if (this.deps.runs && this.currentRunId) {
        await this.deps.runs.end(this.currentRunId, 'error');
      }
      this.currentRunId = null;
      await this.broadcast();
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    } finally {
      this.starting = false;
    }
  }

  private filtersDescription(config: AgentConfig): string {
    const parts: string[] = [];
    if (config.search.experience.length) parts.push(`experience:${config.search.experience.join('|')}`);
    if (config.search.remote.length) parts.push(`remote:${config.search.remote.join('|')}`);
    if (config.search.easyApplyOnly) parts.push('easy-apply-only');
    return parts.join(', ') || 'none';
  }

  private async processQueue(config: AgentConfig): Promise<void> {
    while (this.active) {
      await this.waitIfPaused();
      if (!this.active) return;

      const currentQueue = await this.deps.queue.all();
      if (currentQueue.length === 0) {
        runtimeLogger.error('Queue became zero unexpectedly during processing!');
        this.logStage('queue-empty-error', 'Queue was cleared unexpectedly');
        this.traceBuffer.abort('Queue became empty unexpectedly');
        const traceResult = this.traceBuffer.getResult();
        await persistTrace(traceResult);
        await this.stop();
        return;
      }

      if (!await this.verifySession('before application')) {
        await this.stop();
        return;
      }

      await this.controller.humanDelay();

      this.traceBuffer.enter('claimNext');
      const item = await this.deps.queue.claimNext();
      if (!item) {
        this.traceBuffer.exit('claimNext', 'null (queue empty)');
        console.log('[STEP] claimNext: queue empty — returning to search');
        this.logStage('returned-to-search');
        await this.returnToSearch();
        return;
      }
      this.traceBuffer.exit('claimNext', `${item.title} @ ${item.company}`);
      this.currentItem = item;

      await this.patchState({
        phase: 'deciding',
        currentJobId: item.id,
        currentUrl: item.url,
      });
      void this.broadcast();

      const platform = platformFromUrl(item.url);
      const applyType = applyTypeOf(item);
      if (!this.platformEnabled(config.behavior, platform)) {
        this.logDecision(item, platform, applyType, false, 'platform-disabled');
        await this.finalizeSkip(item, 'platform-disabled');
        this.logStage('returned-to-queue', `${item.title} skipped (platform-disabled)`);
        continue;
      }
      this.logDecision(item, platform, applyType, true, 'selected');
      this.logStage('job-selected', `${item.title} @ ${item.company}`);

      await this.patchState({
        phase: 'applying',
        currentJobId: item.id,
        currentUrl: item.url,
      });
      void this.broadcast();

      try {
        this.traceBuffer.enter('applyJob', `${item.title} @ ${item.company}`);
        console.log(`[STEP] applyJob start: ${item.title} @ ${item.company}`);
        const result = await this.applyJobWithRetry(item, config);
        this.traceBuffer.exit('applyJob', result.outcome.kind);
        console.log(`[STEP] applyJob done: ${item.title} @ ${item.company} -> ${result.outcome.kind}`);
        await this.finalizeJob(item, result);
        this.logStage('returned-to-queue', `${item.title} ${result.outcome.kind}`);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        this.traceBuffer.exit('applyJob', 'failed');
        console.log(`[STEP] applyJob error: ${item.title} @ ${item.company} -> ${errorMsg}`);
        runtimeLogger.error(`Job application failed for ${item.title}: ${errorMsg}`);
        await this.finalizeJob(item, {
          platform: 'linkedin',
          outcome: { kind: 'failed', error: errorMsg },
        });
        this.logStage('returned-to-queue', `${item.title} failed`);
      }
    }
  }

  private async returnToSearch(): Promise<void> {
    const tabId = this.controller.getState()?.tabId;
    if (tabId == null) return;
    const url = this.currentSearchUrl || SEARCH_URL_PREFIX;
    await this.patchState({ phase: 'searching', currentUrl: url });
    void this.broadcast();
    await this.controller.navigate(tabId, url);
  }

  private platformEnabled(behavior: AgentBehaviorConfig, platform: PlatformId): boolean {
    switch (platform) {
      case 'linkedin':
        return behavior.enableLinkedIn;
      case 'greenhouse':
        return behavior.enableGreenhouse;
      case 'lever':
        return behavior.enableLever;
      case 'ashby':
        return behavior.enableAshby;
      case 'workday':
        return behavior.enableWorkday;
      case 'universal':
        return behavior.enableUniversal;
    }
  }

  private logDecision(
    item: QueueItem,
    platform: PlatformId,
    applyType: ApplyType,
    decision: boolean,
    reason: string,
  ): void {
    runtimeLogger.info(
      `decision platform=${platform} company=${item.company} role=${item.title} type=${applyType} decision=${decision ? 'apply' : 'skip'} reason=${reason}`,
    );
  }

  private inferSkipReason(reason: string): SkipReason {
    const r = reason.toLowerCase();
    if (r.includes('no apply method')) return 'no-apply-button';
    if (r.includes('external apply')) return 'external-apply-unsupported';
    if (r.includes('easy apply modal') || r.includes('did not open')) return 'easy-apply-missing';
    if (r.includes('did not load')) return 'navigation-failed';
    if (r.includes('already applied')) return 'already-applied';
    if (r.includes('closed')) return 'application-closed';
    if (r.includes('experience')) return 'minimum-experience-not-met';
    if (r.includes('manual') || r.includes('verify')) return 'manual-verification-required';
    return 'unknown-error';
  }

  private async finalizeSkip(item: QueueItem, reason: SkipReason): Promise<void> {
    const durationMs = this.now() - item.statusChangedAt;
    await this.deps.queue.skip(item.id, SKIP_REASON_LABELS[reason] ?? reason);
    await this.deps.recordApplication({
      id: createId(),
      company: item.company,
      role: item.title,
      platform: platformFromUrl(item.url),
      url: item.url,
      appliedAt: new Date(this.now()).toISOString(),
      notes: '',
      status: 'skipped',
      durationMs,
      applyType: applyTypeOf(item),
      skipReason: reason,
      step: 'skipped',
      attempts: item.attempt + 1,
      runId: this.currentRunId ?? undefined,
      runDate: new Date(this.now()).toISOString(),
      searchPhrase: this.currentSearchPhrase || undefined,
    });
    this.emitResult(item, 'skipped', SKIP_REASON_LABELS[reason] ?? reason);
    this.logStage('tracker-saved', `${item.title} skipped`);
    if (this.deps.runs && this.currentRunId) {
      await this.deps.runs.recordResult(this.currentRunId, 'skipped');
    }
    await this.patchState({ currentJobId: null });
    void this.broadcast();
  }

  private async applyJob(item: QueueItem, config: AgentConfig): Promise<AgentApplyResult> {
    const tabId = this.controller.getState()?.tabId;
    if (tabId == null) {
      return { outcome: { kind: 'failed', error: 'No agent tab' }, platform: 'linkedin' };
    }

    const behavior = config.behavior;
    const basePlatform = platformFromUrl(item.url);
    const onLinkedIn = basePlatform === 'linkedin';

    await this.patchState({ phase: 'applying', currentUrl: item.url });
    this.logStage('job-opened', `${item.title} @ ${item.company}`);
    await this.controller.navigate(tabId, item.url);

    const navTimeout = this.deps.searchTimeoutMs ?? SEARCH_TIMEOUT_MS;
    const jobUrlBase = item.url.split('?')[0] ?? item.url;
    const navResult = await this.controller.verifyNavigation(tabId, jobUrlBase, navTimeout);
    if (!navResult.ok) {
      this.logStageFailed('job-opened', navResult.reason);
      return {
        outcome: { kind: 'skipped', reason: `Navigation failed: ${navResult.reason}` },
        platform: basePlatform,
        skipReason: 'navigation-failed',
      };
    }

    await this.wait(this.deps.jobNavDelayMs ?? JOB_NAV_DELAY_MS);

    if (this.deps.hasApplication && onLinkedIn) {
      const exists = await this.deps.hasApplication(item.url);
      this.logStage('already-applied-check', exists ? 'already in tracker — skipping' : 'ok');
      if (exists) {
        return {
          outcome: { kind: 'skipped', reason: 'Already applied to this job' },
          platform: basePlatform,
          skipReason: 'already-applied',
        };
      }
    }

    this.logStage('apply-method-detection', item.url);
    let detection = await this.pollDetectApply(tabId, item);
    if (!detection?.ready && onLinkedIn && this.deps.clickJobCard) {
      this.logStageFailed('job-details-loaded', 'direct navigation failed; trying job-card recovery');
      const recovered = await this.tryRecoverJobCard(tabId, item);
      if (recovered) detection = await this.pollDetectApply(tabId, item);
    }

    if (!detection?.ready) {
      const skipReason: SkipReason = detection?.closed ? 'application-closed' : 'navigation-failed';
      this.logStageFailed('job-details-loaded', skipReason === 'application-closed' ? 'position closed' : 'job details did not load');
      return {
        outcome: { kind: 'skipped', reason: 'Job page did not load' },
        platform: basePlatform,
        skipReason,
      };
    }

    this.logStage('job-details-loaded', detection.title ? `${detection.title} @ ${detection.company ?? ''}` : item.url);

    if (onLinkedIn) {
      if (detection.applyMethod === 'none') {
        const detail = detection.reason
          ? `no apply method detected: ${detection.reason}`
          : 'no apply method detected';
        this.logStageFailed('job-details-loaded', detail);
        if (this.deps.saveDebugCapture) {
          void this.deps.saveDebugCapture({
            url: item.url,
            pageTitle: detection.title ?? item.title,
            detectedMethod: 'none',
            confidence: detection.confidence ?? 0,
            candidates: detection.detectedButtons ?? [],
            reason: detection.reason ?? 'no apply method',
            domSnapshot: detection.domSnapshot,
          });
        }
        return {
          outcome: { kind: 'skipped', reason: 'No apply method on this page' },
          platform: basePlatform,
          skipReason: 'no-apply-button',
        };
      }
      const applyType: ApplyType = detection.applyMethod === 'easy-apply' ? 'easy-apply' : 'external';
      await this.deps.queue.setApplyType(item.id, applyType);
      item.applyType = applyType;
      if (applyType === 'easy-apply' && !behavior.enableEasyApply) {
        return { outcome: { kind: 'skipped', reason: 'Easy Apply disabled' }, platform: basePlatform, skipReason: 'apply-type-disabled' };
      }
      if (applyType === 'external' && !behavior.enableExternalApply) {
        return { outcome: { kind: 'skipped', reason: 'External apply disabled' }, platform: basePlatform, skipReason: 'apply-type-disabled' };
      }
      this.logStage(applyType === 'easy-apply' ? 'easy-apply-found' : 'external-apply-found', detection.externalApplyUrl ?? item.url);
    }

    let result = await this.deps.processJob(tabId, item);

    if (result.externalApplyUrl) {
      const externalPlatform = platformFromUrl(result.externalApplyUrl);
      if (!this.platformEnabled(behavior, externalPlatform)) {
        return {
          outcome: { kind: 'skipped', reason: 'Platform disabled for this employer site' },
          platform: externalPlatform,
          skipReason: 'platform-disabled',
        };
      }
      this.logStage('external-link-opened', result.externalApplyUrl);
      await this.patchState({ phase: 'applying', currentUrl: result.externalApplyUrl });
      await this.controller.navigate(tabId, result.externalApplyUrl);
      await this.wait(this.deps.jobNavDelayMs ?? JOB_NAV_DELAY_MS);
      const externalDetection = await this.pollDetectApply(tabId, item);
      if (!externalDetection?.ready) {
        this.logStageFailed('website-loaded', 'external form did not load');
        return {
          outcome: { kind: 'skipped', reason: 'External site did not load' },
          platform: externalPlatform,
          skipReason: 'external-apply-unsupported',
        };
      }
      this.logStage('website-loaded', result.externalApplyUrl);
      result = await this.deps.processJob(tabId, item);
    }

    return result;
  }

  private async pollDetectApply(tabId: number, item: QueueItem): Promise<AgentDetectApplyReply | null> {
    const timeout = this.deps.detectApplyTimeoutMs ?? DETECT_TIMEOUT_MS;
    const interval = this.deps.detectPollIntervalMs ?? DETECT_POLL_INTERVAL_MS;
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const reply = await this.deps.detectApply(tabId, item, timeout);
      if (reply?.ok && (reply.ready || reply.closed)) return reply;
      await this.wait(interval);
    }
    return null;
  }

  private async tryRecoverJobCard(tabId: number, item: QueueItem): Promise<boolean> {
    const searchUrl = item.collectedFromUrl || this.currentSearchUrl || SEARCH_URL_PREFIX;
    await this.controller.navigate(tabId, searchUrl);
    await this.wait(this.deps.jobNavDelayMs ?? JOB_NAV_DELAY_MS);
    const clicked = await this.deps.clickJobCard?.(tabId, item) ?? false;
    if (!clicked) return false;
    await this.wait(this.deps.recoveryDelayMs ?? RECOVERY_DELAY_MS);
    this.deps.onEvent?.({
      id: createId(),
      ts: this.now(),
      kind: 'recovery',
      label: 'Job card recovery',
      detail: `${item.title} @ ${item.company}`,
      jobId: item.jobId,
      company: item.company,
      role: item.title,
    });
    return true;
  }

  private async applyJobWithRetry(item: QueueItem, config: AgentConfig): Promise<AgentApplyResult> {
    let result = await this.applyJob(item, config);
    if (result.outcome.kind !== 'failed') return result;

    const retryable = await this.deps.queue.retry(item.id);
    if (!retryable) return result;

    this.deps.onEvent?.({
      id: createId(),
      ts: this.now(),
      kind: 'retry',
      label: 'Retrying',
      detail: `${item.title} @ ${item.company} — ${result.outcome.error}`,
      jobId: item.jobId,
      company: item.company,
      role: item.title,
      data: { attempt: item.attempt + 1 },
    });

    await this.wait(config.behavior.retryPolicy.backoffMs ?? 0);
    result = await this.applyJob(item, config);
    return result;
  }

  private async finalizeJob(item: QueueItem, result: AgentApplyResult): Promise<void> {
    const outcome = result.outcome;
    const durationMs = this.now() - item.statusChangedAt;
    const applyType = applyTypeOf(item);
    const baseRecord: Omit<ApplicationRecord, 'status'> = {
      id: createId(),
      company: item.company,
      role: item.title,
      platform: result.platform,
      url: item.url,
      appliedAt: new Date(this.now()).toISOString(),
      notes: '',
      durationMs,
      applyType,
      attempts: item.attempt + 1,
      runId: this.currentRunId ?? undefined,
      runDate: new Date(this.now()).toISOString(),
      searchPhrase: this.currentSearchPhrase || undefined,
      unknownFields: outcome.kind === 'pending' ? outcome.unknownFields : undefined,
      fieldsFilled: result.fieldsFilled,
    };
    const runStatus = (status: AgentResultStatus): void => {
      if (this.deps.runs && this.currentRunId) {
        void this.deps.runs.recordResult(this.currentRunId, status);
      }
    };

    if (outcome.kind === 'review') {
      await this.deps.queue.complete(item.id);
      await this.deps.recordApplication({
        ...baseRecord,
        status: 'pending',
        notes: 'Filled to review; awaiting final submit',
        step: 'review',
        reviewReached: true,
      });
      this.emitResult(item, 'review');
      runStatus('review');
      this.logStage('tracker-saved', `${item.title} at review`);
    } else if (outcome.kind === 'submitted') {
      await this.deps.queue.complete(item.id);
      await this.deps.recordApplication({
        ...baseRecord,
        status: 'submitted',
        step: 'submitted',
        reviewReached: true,
        submitted: true,
      });
      this.emitResult(item, 'submitted', undefined, undefined, result.fieldsFilled);
      runStatus('submitted');
      this.logStage('application-complete', `${item.title} @ ${item.company}`);
      this.logStage('tracker-saved', `${item.title} submitted`);
    } else if (outcome.kind === 'pending') {
      const reason = outcome.reason || 'Manual intervention required';
      // Mark the job as paused_manual (NOT skipped) so it survives crashes
      await this.deps.queue.pauseManual(item.id, reason);
      await this.deps.recordApplication({
        ...baseRecord,
        status: 'pending',
        failureReason: reason,
        step: 'pending',
      });
      this.emitResult(item, 'pending', reason, outcome.unknownFields, result.fieldsFilled, outcome.action);
      runStatus('pending');
      this.logStage('tracker-saved', `${item.title} pending — waiting for user`);

      // Store context so resumeWithAnswers can continue on the same page
      const tabId = this.controller.getState()?.tabId;
      if (tabId != null) {
        this.pendingContext = { item, result, tabId };
      }

      // Halt the processQueue loop — modal stays open, no navigation
      this.paused = true;
      await this.patchState({ phase: 'paused', currentJobId: item.id });
      void this.broadcast();
      runtimeLogger.info(`Paused for manual input on ${item.title} @ ${item.company}`);
    } else if (outcome.kind === 'skipped') {
      const skipReason = result.skipReason ?? this.inferSkipReason(outcome.reason);
      await this.deps.queue.skip(item.id, outcome.reason);
      await this.deps.recordApplication({
        ...baseRecord,
        status: 'skipped',
        failureReason: outcome.reason,
        skipReason,
        step: 'skipped',
      });
      this.emitResult(item, 'skipped', outcome.reason);
      runStatus('skipped');
      this.logStage('tracker-saved', `${item.title} skipped`);
    } else {
      const screenshot = await this.captureFailure(item, result);
      await this.deps.queue.fail(item.id, outcome.error);
      await this.deps.recordApplication({
        ...baseRecord,
        status: 'error',
        failureReason: outcome.error,
        step: 'error',
        screenshot,
      });
      this.emitResult(item, 'failed', outcome.error);
      runStatus('failed');
      await this.traceFailure(item, result, screenshot);
      this.logStage('tracker-saved', `${item.title} failed`);
    }

    await this.patchState({ currentJobId: null });
    void this.broadcast();
  }

  private async traceFailure(item: QueueItem, result: AgentApplyResult, screenshot: string | null): Promise<void> {
    if (!this.deps.runs || !this.currentRunId) return;
    const tabId = this.controller.getState()?.tabId ?? null;
    let surface: { buttons: ApplyCandidate[]; inputs: string[]; forms: string[] } | null = null;
    if (tabId != null && this.deps.captureDebugSurface) {
      try {
        surface = await this.deps.captureDebugSurface(tabId);
      } catch {
        surface = null;
      }
    }
    const state = this.controller.getState();
    const error = result.outcome.kind === 'failed' ? result.outcome.error : '';
    await this.deps.runs.addTimeline({
      stage: this.currentStage ?? 'universal-form-started',
      action: `failure: ${error}`,
      result: 'failure',
      reason: error,
      jobId: item.id,
      company: item.company,
      role: item.title,
      platform: result.platform,
      url: item.url,
      retryCount: item.attempt,
      debug: {
        screenshot,
        url: item.url,
        visibleButtons: surface?.buttons,
        visibleInputs: surface?.inputs,
        visibleForms: surface?.forms,
        queueItem: {
          id: item.id,
          title: item.title,
          company: item.company,
          url: item.url,
          status: item.status,
          attempt: item.attempt,
        },
        stage: this.currentStage ?? undefined,
        browserState: {
          phase: state?.phase ?? '',
          currentUrl: state?.currentUrl ?? '',
          currentJobId: state?.currentJobId ?? null,
        },
      },
    });
  }

  private async captureFailure(item: QueueItem, result: AgentApplyResult): Promise<string | null> {
    if (!this.deps.recordFailure) return null;
    const tabId = this.controller.getState()?.tabId;
    let domSnapshot = '';
    if (tabId != null) {
      try {
        domSnapshot = (await this.deps.captureSnapshot(tabId)) ?? '';
      } catch {
        domSnapshot = '';
      }
    }
    const windowId = this.controller.getState()?.windowId ?? null;
    let screenshot: string | null = null;
    if (windowId != null) {
      try {
        screenshot = await this.controller.screenshot(windowId);
      } catch {
        screenshot = null;
      }
    }
    const error = result.outcome.kind === 'failed' ? result.outcome.error : '';
    await this.deps.recordFailure({
      platform: result.platform,
      url: item.url,
      error,
      domSnapshot,
      screenshot,
    });
    return screenshot;
  }

  async stop(): Promise<void> {
    console.log('[STOP] stopping agent runtime');
    this.active = false;
    this.paused = false;
    this.pauseWaiter?.();
    this.pauseWaiter = null;
    if (this.deps.runs && this.currentRunId) {
      await this.deps.runs.end(this.currentRunId, 'aborted');
    }
    this.currentRunId = null;
    await this.patchState({ phase: 'idle', active: false, currentJobId: null });
    void this.broadcast();
  }

  async pause(): Promise<void> {
    if (!this.active) return;
    this.paused = true;
    await this.patchState({ phase: 'paused' });
    void this.broadcast();
  }

  async resume(): Promise<void> {
    if (!this.paused) return;
    this.paused = false;
    this.pendingContext = null;
    this.pauseWaiter?.();
    this.pauseWaiter = null;
    const state = this.controller.getState();
    const phase = state?.currentJobId ? 'applying' : 'searching';
    await this.patchState({ phase });
    void this.broadcast();
  }

  /**
   * Called by the dashboard when the user supplies answers for pending fields.
   * Saves each answer to the vault, then re-runs the engine on the same page
   * (modal is still open) so it can fill the newly-known fields and continue.
   */
  async resumeWithAnswers(answers: Record<string, string>, remember: Record<string, boolean>): Promise<void> {
    if (!this.pendingContext) {
      runtimeLogger.warn('resumeWithAnswers called but no pendingContext');
      return;
    }

    const { item, tabId } = this.pendingContext;
    runtimeLogger.info(`Resuming with ${Object.keys(answers).length} answers for ${item.title}`);

    // 1. Save answers to vault (non-blocking embedding)
    for (const [label, answer] of Object.entries(answers)) {
      if (answer && remember[label] !== false) {
        try {
          await this.deps.learnAnswer?.(label, answer);
        } catch (err) {
          runtimeLogger.warn(`Failed to save answer for "${label}": ${err}`);
        }
      }
    }

    // 2. Unpause the queue item back to running
    await this.deps.queue.unpauseManual(item.id);

    // 3. Re-run the engine on the same tab (modal is still open)
    this.logStage('job-selected', `Resuming ${item.title} @ ${item.company}`);
    try {
      const result = await this.deps.processJob(tabId, item);
      this.pendingContext = null;
      await this.finalizeJob(item, result);
      this.logStage('returned-to-queue', `${item.title} ${result.outcome.kind}`);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      runtimeLogger.error(`Resume failed for ${item.title}: ${errorMsg}`);
      this.pendingContext = null;
      await this.finalizeJob(item, {
        platform: 'linkedin',
        outcome: { kind: 'failed', error: errorMsg },
      });
    }

    // 4. If still paused from a NEW pending (recursive), don't unpause
    if (this.pendingContext) {
      runtimeLogger.info('New pending context set after resume — staying paused');
      return;
    }

    // 5. Unpause the loop so processQueue continues to the next job
    this.paused = false;
    this.pauseWaiter?.();
    this.pauseWaiter = null;
    await this.patchState({ phase: 'applying' });
    void this.broadcast();
  }
}
