import { describe, expect, it } from 'vitest';
import { AgentRuntime } from '@/src/agent/runtime';
import { BrowserController } from '@/src/agent/browser-controller';
import { QueueManager } from '@/src/agent/queue-manager';
import type { AgentWindowInfo, KVStore, WindowDriver } from '@/src/agent/types';
import type { AgentDetectApplyReply } from '@/src/messages/protocol';
import type { AgentApplyResult, AgentConfig, AgentResultEntry, AgentStage, ApplicationRecord, BrowserState, QueueItem, QueueItemInput } from '@/src/shared/types';
import type { ApplyCandidate } from '@/src/shared/types';
import type { DebugCaptureInput } from '@/src/core/debug-capture';
import type { RunTracking } from '@/src/agent/runtime';

function makeState(overrides: Partial<BrowserState> = {}): BrowserState {
  return {
    version: 1,
    sessionId: 'session-1',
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
    ...overrides,
  };
}

class FakeDriver implements WindowDriver {
  windows = new Map<number, AgentWindowInfo>();
  urls = new Map<number, string>();
  navLog: string[] = [];
  removedCb: ((windowId: number) => void) | null = null;
  private nextId = 1;

  async createWindow(url: string): Promise<AgentWindowInfo> {
    const windowId = this.nextId++;
    const tabId = this.nextId++;
    this.windows.set(windowId, { windowId, tabId });
    this.urls.set(tabId, url);
    this.navLog.push(url);
    return { windowId, tabId };
  }

  async getWindow(windowId: number): Promise<AgentWindowInfo | null> {
    return this.windows.get(windowId) ?? null;
  }

  async navigate(tabId: number, url: string): Promise<void> {
    this.urls.set(tabId, url);
    this.navLog.push(url);
  }

  async getTabUrl(tabId: number): Promise<string | null> {
    return this.urls.get(tabId) ?? null;
  }

  async captureVisibleTab(): Promise<string | null> {
    return 'data:image/png;base64,abc';
  }

  onWindowRemoved(cb: (windowId: number) => void): () => void {
    this.removedCb = cb;
    return () => {
      this.removedCb = null;
    };
  }
}

class StuckDriver implements WindowDriver {
  async createWindow(): Promise<AgentWindowInfo> {
    return { windowId: 1, tabId: 2 };
  }
  async getWindow(): Promise<AgentWindowInfo | null> {
    return { windowId: 1, tabId: 2 };
  }
  async navigate(): Promise<void> {
    /* never reaches the search URL */
  }
  async getTabUrl(): Promise<string | null> {
    return 'https://www.linkedin.com/feed/';
  }
  async captureVisibleTab(): Promise<string | null> {
    return null;
  }
  onWindowRemoved(): () => void {
    return () => {};
  }
}

function memoryStore(): KVStore {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      map.set(key, value);
    },
  };
}

function makeConfig(partial?: Partial<AgentConfig>): AgentConfig {
  return {
    search: {
      keywords: ['software engineer'],
      locations: ['Remote'],
      experience: [],
      remote: [],
      easyApplyOnly: false,
      maxJobsToCollect: 5,
    },
    decisions: { requiredKeywordHits: 1, companyBlacklist: [], roleBlacklist: [], maxApplications: 5 },
    behavior: {
      autoSubmitEasyApply: false,
      autoSubmitExternalApply: false,
      pauseAtReview: true,
      enableEasyApply: true,
      enableExternalApply: true,
      enableLinkedIn: true,
      enableGreenhouse: true,
      enableLever: true,
      enableAshby: true,
      enableWorkday: true,
      enableUniversal: true,
      retryPolicy: { maxAttempts: 3, backoffMs: 0 },
      collectScreenshots: false,
    },
    ...partial,
  };
}

function defaultProcessJob(_tabId: number, _job: QueueItem): Promise<AgentApplyResult> {
  return Promise.resolve({ outcome: { kind: 'submitted' }, platform: 'linkedin' });
}

function defaultDetectApply(_tabId: number, _job: QueueItem, _timeoutMs: number): Promise<AgentDetectApplyReply> {
  return Promise.resolve({ ok: true, ready: true, applyMethod: 'easy-apply' });
}

function defaultApplyDeps() {
  return {
    processJob: defaultProcessJob,
    detectApply: defaultDetectApply,
    recordApplication: async () => {},
    captureSnapshot: async () => 'snapshot',
  };
}

interface HarnessAgentOverrides {
  detectApply?: (tabId: number, job: QueueItem, timeoutMs: number) => Promise<AgentDetectApplyReply | null>;
  clickJobCard?: (tabId: number, job: QueueItem) => Promise<boolean>;
  onResult?: (entry: AgentResultEntry) => void;
  saveDebugCapture?: (input: DebugCaptureInput) => void;
  runs?: RunTracking;
  captureDebugSurface?: (tabId: number) => Promise<{ buttons: ApplyCandidate[]; inputs: string[]; forms: string[] } | null>;
}

function makeHarness(
  collectResult?: { ok: boolean; jobs?: QueueItemInput[]; error?: string },
  processJobOverride?: (tabId: number, job: QueueItem) => Promise<AgentApplyResult>,
  configOverride?: Partial<AgentConfig>,
  agentOverrides: HarnessAgentOverrides = {},
) {
  const driver = new FakeDriver();
  const controller = new BrowserController({
    driver,
    getState: () => state,
    saveState: async (patch) => {
      state = { ...state, ...patch };
    },
    humanDelayMs: 0,
    searchTransitionDelayMs: 0,
  });
  let state = makeState();
  const queue = new QueueManager(memoryStore());
  const statuses: Array<{ phase: string; active: boolean }> = [];
  const processed: QueueItem[] = [];
  const records: ApplicationRecord[] = [];
  const failures: Array<{ url: string; error: string }> = [];
  const stages: AgentStage[] = [];
  const results: AgentResultEntry[] = [];
  const debugCaptures: DebugCaptureInput[] = [];
  const runtime = new AgentRuntime({
    controller,
    queue,
    getConfig: async () => makeConfig(configOverride),
    collect: async () => collectResult ?? { ok: true, jobs: [] },
    processJob: async (tabId, job) => {
      processed.push(job);
      return processJobOverride ? processJobOverride(tabId, job) : { outcome: { kind: 'submitted' }, platform: 'linkedin' };
    },
    detectApply: agentOverrides.detectApply ?? defaultDetectApply,
    clickJobCard: agentOverrides.clickJobCard,
    recordApplication: async (record) => {
      records.push(record);
    },
    captureSnapshot: async () => 'snapshot',
     recordFailure: async (input) => {
      failures.push({ url: input.url, error: input.error });
    },
    saveDebugCapture: async (input) => {
      debugCaptures.push(input);
      agentOverrides.saveDebugCapture?.(input);
    },
    ...(agentOverrides.runs ? { runs: agentOverrides.runs } : {}),
    ...(agentOverrides.captureDebugSurface ? { captureDebugSurface: agentOverrides.captureDebugSurface } : {}),
    onStatus: (payload) => {
      statuses.push({ phase: payload.state.phase, active: payload.state.active });
    },
    onStage: (entry) => {
      stages.push(entry.stage);
    },
    onResult: (entry) => {
      results.push(entry);
      agentOverrides.onResult?.(entry);
    },
    now: () => 123,
    jobNavDelayMs: 0,
    detectApplyTimeoutMs: 50,
    detectPollIntervalMs: 1,
  });
  return { runtime, controller, queue, driver, getState: () => state, statuses, processed, records, failures, stages, results, debugCaptures };
}

describe('AgentRuntime', () => {
  it('rejects start when no keywords are configured', async () => {
    const driver = new FakeDriver();
    const controller = new BrowserController({
      driver,
      getState: () => makeState(),
      saveState: async () => {},
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => makeConfig({ search: { ...makeConfig().search, keywords: [] } }),
      collect: async () => ({ ok: true, jobs: [] }),
      now: () => 1,
      ...defaultApplyDeps(),
    });
    const result = await runtime.start();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('keywords');
  });

  it('allows starting again after a run completes', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime } = makeHarness({ ok: true, jobs });
    const first = await runtime.start();
    expect(first.ok).toBe(true);
    expect(runtime.isActive()).toBe(false);
    const second = await runtime.start();
    expect(second.ok).toBe(true);
  });

  it('rejects concurrent start calls — only one proceeds', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime } = makeHarness({ ok: true, jobs });
    const [a, b] = await Promise.all([runtime.start(), runtime.start()]);
    const results = [a, b];
    const succeeded = results.filter((r) => r.ok);
    const rejected = results.filter((r) => !r.ok);
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.error).toContain('already running');
  });

  it('runs a full search-collect-enqueue cycle', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, driver, getState, queue } = makeHarness({ ok: true, jobs });
    const result = await runtime.start();

    expect(result.ok).toBe(true);
    expect(getState().phase).toBe('done');
    expect(getState().active).toBe(false);
    expect(driver.urls.size).toBeGreaterThan(0);
    const collected = await queue.all();
    expect(collected).toHaveLength(1);
    expect(collected[0]?.title).toBe('Engineer');
  });

  it('executes every search keyword phrase as a separate query', async () => {
    const config = makeConfig({
      search: {
        ...makeConfig().search,
        keywords: ['Java Developer', 'Software Engineer', 'Backend Developer'],
      },
    });
    const driver = new FakeDriver();
    let state = makeState();
    const controller = new BrowserController({
      driver,
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    let collectCalls = 0;
    const seenUrls: string[] = [];
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => config,
      collect: async () => {
        collectCalls += 1;
        seenUrls.push((await driver.getTabUrl(2)) ?? '');
        return { ok: true, jobs: [] };
      },
      now: () => 1,
      jobNavDelayMs: 0,
      ...defaultApplyDeps(),
    });
    await runtime.start();

    expect(collectCalls).toBe(3);
    expect(seenUrls.some((u) => u.includes('keywords=Java+Developer'))).toBe(true);
    expect(seenUrls.some((u) => u.includes('keywords=Software+Engineer'))).toBe(true);
    expect(seenUrls.some((u) => u.includes('keywords=Backend+Developer'))).toBe(true);
  });

  it('deduplicates jobs collected across multiple queries', async () => {
    const config = makeConfig({
      search: { ...makeConfig().search, keywords: ['Java Developer', 'Software Engineer'] },
    });
    const driver = new FakeDriver();
    let state = makeState();
    const controller = new BrowserController({
      driver,
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const queue = new QueueManager(memoryStore());
    let call = 0;
    const runtime = new AgentRuntime({
      controller,
      queue,
      getConfig: async () => config,
      collect: async () => {
        call += 1;
        if (call === 1) {
          return {
            ok: true,
            jobs: [
              { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
              { jobId: '2', title: 'Designer', company: 'Beta', location: 'Remote', url: 'https://linkedin.com/jobs/view/2' },
            ],
          };
        }
        return {
          ok: true,
          jobs: [
            { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
            { jobId: '3', title: 'Manager', company: 'Gamma', location: 'Remote', url: 'https://linkedin.com/jobs/view/3' },
          ],
        };
      },
      now: () => 1,
      jobNavDelayMs: 0,
      ...defaultApplyDeps(),
    });
    await runtime.start();

    const collected = await queue.all();
    expect(collected).toHaveLength(3);
    const ids = collected.map((j) => j.jobId).sort();
    expect(ids).toEqual(['1', '2', '3']);
  });

  it('continues with the next query when one query fails to load', async () => {
    class FlakyDriver extends FakeDriver {
      failFirst = true;
      override async getTabUrl(tabId: number): Promise<string | null> {
        if (this.failFirst) {
          this.failFirst = false;
          return 'https://www.linkedin.com/feed/';
        }
        return super.getTabUrl(tabId);
      }
    }
    const config = makeConfig({
      search: { ...makeConfig().search, keywords: ['Java Developer', 'Software Engineer'] },
    });
    const driver = new FlakyDriver();
    let state = makeState();
    const controller = new BrowserController({
      driver,
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    let collectCalls = 0;
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => config,
      collect: async () => {
        collectCalls += 1;
        if (collectCalls >= 2) {
          return { ok: true, jobs: [
            { jobId: 's1', title: 'Software Engineer', company: 'TestCo', location: 'Remote', url: 'https://linkedin.com/jobs/view/s1' },
          ] };
        }
        return { ok: true, jobs: [] };
      },
      now: () => 1,
      searchTimeoutMs: 20,
      jobNavDelayMs: 0,
      ...defaultApplyDeps(),
    });
    const result = await runtime.start();

    expect(result.ok).toBe(true);
    expect(collectCalls).toBe(2);
  });

  it('returns an error when no query yields results', async () => {
    class NeverDriver extends FakeDriver {
      override async getTabUrl(): Promise<string | null> {
        return 'https://www.linkedin.com/feed/';
      }
    }
    const config = makeConfig({
      search: { ...makeConfig().search, keywords: ['Java Developer'] },
    });
    const driver = new NeverDriver();
    let state = makeState();
    const controller = new BrowserController({
      driver,
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => config,
      collect: async () => ({ ok: true, jobs: [] }),
      now: () => 1,
      searchTimeoutMs: 20,
      jobNavDelayMs: 0,
      ...defaultApplyDeps(),
    });
    const result = await runtime.start();

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Navigation timeout');
  });

  it('navigates to a search URL built from keywords', async () => {
    const { runtime, driver, queue } = makeHarness({ ok: true, jobs: [] });
    await runtime.start();
    const url = [...driver.urls.values()][0] ?? '';
    expect(url).toContain('linkedin.com/jobs/search');
    expect(url).toContain('keywords=software+engineer');
    expect((await queue.all()).length).toBe(0);
  });

  it('returns an error when the search page never loads', async () => {
    let state = makeState();
    const controller = new BrowserController({
      driver: new StuckDriver(),
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => makeConfig(),
      collect: async () => ({ ok: true, jobs: [] }),
      now: () => 1,
      searchTimeoutMs: 20,
      ...defaultApplyDeps(),
    });
    const result = await runtime.start();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Navigation timeout');
  });

   it('returns an error when collection fails', async () => {
     const { runtime } = makeHarness({ ok: false, error: 'boom' });
     const result = await runtime.start();
     expect(result.ok).toBe(false);
     expect(result.error).toBe('boom');
   });

   it('returns an error when the agent window has no tab', async () => {
     const driver: WindowDriver = {
       async createWindow(): Promise<AgentWindowInfo> {
         return { windowId: 1, tabId: null };
       },
       async getWindow(): Promise<AgentWindowInfo | null> {
         return { windowId: 1, tabId: null };
       },
       async navigate(): Promise<void> {},
       async getTabUrl(): Promise<string | null> {
         return null;
       },
       async captureVisibleTab(): Promise<string | null> {
         return null;
       },
       onWindowRemoved(): () => void {
         return () => {};
       },
     };
      let state = makeState();
      const controller = new BrowserController({
        driver,
        getState: () => state,
        saveState: async (patch) => {
          state = { ...state, ...patch };
        },
        humanDelayMs: 0,
        searchTransitionDelayMs: 0,
      });
      const runtime = new AgentRuntime({
       controller,
       queue: new QueueManager(memoryStore()),
       getConfig: async () => makeConfig(),
       collect: async () => ({ ok: true, jobs: [] }),
       now: () => 1,
       ...defaultApplyDeps(),
     });
     const result = await runtime.start();
     expect(result.ok).toBe(false);
     expect(result.error).toBe('Agent window has no tab');
     expect(state.phase).toBe('idle');
   });

   it('requeues interrupted running jobs on start', async () => {
    const store = memoryStore();
    const queue = new QueueManager(store);
    await queue.enqueue([
      { jobId: '1', title: 'T', company: 'C', location: 'L', url: 'https://linkedin.com/jobs/view/1' },
    ]);
    await queue.claimNext();

    const driver = new FakeDriver();
    let state = makeState();
    const controller = new BrowserController({
      driver,
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const runtime = new AgentRuntime({
      controller,
      queue,
      getConfig: async () => makeConfig(),
      collect: async () => ({ ok: true, jobs: [
        { jobId: '2', title: 'Extra', company: 'X', location: 'Y', url: 'https://linkedin.com/jobs/view/2' },
      ] }),
      now: () => 1,
      ...defaultApplyDeps(),
    });
    await runtime.start();
    const stats = await queue.stats();
    expect(stats.running).toBe(0);
    expect(stats.pending).toBe(0);
    expect(stats.completed).toBeGreaterThanOrEqual(1);
  });

  it('stops and resets to idle', async () => {
    const { runtime, getState } = makeHarness({ ok: true, jobs: [] });
    await runtime.start();
    await runtime.stop();
    expect(getState().phase).toBe('idle');
    expect(getState().active).toBe(false);
    expect(runtime.isActive()).toBe(false);
  });

  it('pause and resume update the phase and broadcast', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, getState } = makeHarness(
      { ok: true, jobs },
      () => new Promise<AgentApplyResult>(() => {
        /* never resolves — keeps the agent in applying phase */
      }),
    );
    const startP = runtime.start();
    startP.catch(() => {});
    await new Promise((r) => setTimeout(r, 200));
    await runtime.pause();
    expect(getState().phase).toBe('paused');
    await runtime.resume();
    expect(getState().phase).toBe('applying');
    await runtime.stop();
  });

  it('reports an error phase and broadcasts when start throws', async () => {
    let state = makeState();
    const controller = new BrowserController({
      driver: new FakeDriver(),
      getState: () => state,
      saveState: async (patch) => {
        state = { ...state, ...patch };
      },
      humanDelayMs: 0,
      searchTransitionDelayMs: 0,
    });
    const statuses: string[] = [];
    const runtime = new AgentRuntime({
      controller,
      queue: new QueueManager(memoryStore()),
      getConfig: async () => makeConfig(),
      collect: async () => {
        throw new Error('unexpected');
      },
      onStatus: (payload) => {
        statuses.push(payload.state.phase);
      },
      now: () => 1,
      ...defaultApplyDeps(),
    });
    const result = await runtime.start();
    expect(result.ok).toBe(false);
    expect(result.error).toBe('unexpected');
    expect(statuses).toContain('error');
  });

  it('applies each queued job and records submissions', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer A', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
      { jobId: '2', title: 'Engineer B', company: 'Beta', location: 'Remote', url: 'https://linkedin.com/jobs/view/2' },
    ];
    const { runtime, queue, processed, records } = makeHarness({ ok: true, jobs });
    const result = await runtime.start();

    expect(result.ok).toBe(true);
    expect(processed.map((j) => j.jobId)).toEqual(['1', '2']);
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.status === 'submitted')).toBe(true);
    const stats = await queue.stats();
    expect(stats.completed).toBe(2);
    expect(stats.running).toBe(0);
  });

  it('records review outcomes as pending without submitting', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, records } = makeHarness({ ok: true, jobs }, async () => ({
      outcome: { kind: 'review' },
      platform: 'linkedin',
    }));
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('pending');
    const stats = await queue.stats();
    expect(stats.completed).toBe(1);
  });

  it('retries a failed job once, then records the failure', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const calls = { count: 0 };
    const { runtime, queue, records, failures } = makeHarness({ ok: true, jobs }, async () => {
      calls.count += 1;
      if (calls.count === 1) return { outcome: { kind: 'failed', error: 'modal timeout' }, platform: 'linkedin' };
      return { outcome: { kind: 'submitted' }, platform: 'linkedin' };
    });
    await runtime.start();

    expect(calls.count).toBe(2);
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('submitted');
    expect(failures).toHaveLength(0);
    const stats = await queue.stats();
    expect(stats.completed).toBe(1);
  });

  it('marks a job failed when retries are exhausted and captures a failure', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, records, failures } = makeHarness(
      { ok: true, jobs },
      async () => ({ outcome: { kind: 'failed', error: 'modal timeout' }, platform: 'linkedin' }),
    );
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('error');
    expect(records[0]?.failureReason).toBe('modal timeout');
    expect(failures).toHaveLength(1);
    expect(failures[0]?.error).toBe('modal timeout');
    const stats = await queue.stats();
    expect(stats.failed).toBe(1);
  });

  it('follows an external apply URL and processes the job on the redirected page', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    let phase = 0;
    const { runtime, driver, queue, records } = makeHarness({ ok: true, jobs }, async () => {
      phase += 1;
      if (phase === 1) {
        return { outcome: { kind: 'skipped', reason: 'External apply' }, platform: 'linkedin', externalApplyUrl: 'https://jobs.example.com/apply/1' };
      }
      return { outcome: { kind: 'submitted' }, platform: 'universal' };
    });
    await runtime.start();

    expect(driver.navLog).toContain('https://jobs.example.com/apply/1');
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('submitted');
    const stats = await queue.stats();
    expect(stats.completed).toBe(1);
  });

  it('pauses between jobs and resumes to finish the queue', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer A', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
      { jobId: '2', title: 'Engineer B', company: 'Beta', location: 'Remote', url: 'https://linkedin.com/jobs/view/2' },
    ];
    let first = true;
    const { runtime, queue, processed, getState } = makeHarness({ ok: true, jobs }, async () => {
      if (first) {
        first = false;
        void runtime.pause();
      }
      return { outcome: { kind: 'submitted' }, platform: 'linkedin' };
    });
    const run = runtime.start();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(getState().phase).toBe('paused');
    await runtime.resume();
    await run;

    expect(processed.length).toBe(2);
    const stats = await queue.stats();
    expect(stats.completed).toBe(2);
  });

  it('skips jobs when the platform is disabled', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, processed, records } = makeHarness(
      { ok: true, jobs },
      undefined,
      { behavior: { ...makeConfig().behavior, enableLinkedIn: false } },
    );
    await runtime.start();

    expect(processed).toHaveLength(0);
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('platform-disabled');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
    expect(stats.completed).toBe(0);
  });

  it('skips jobs when the detected apply type is disabled', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1', easyApply: false },
    ];
    const { runtime, queue, processed, records } = makeHarness(
      { ok: true, jobs },
      undefined,
      { behavior: { ...makeConfig().behavior, enableExternalApply: false } },
      {
        detectApply: async () => ({ ok: true, ready: true, applyMethod: 'external', externalApplyUrl: 'https://jobs.example.com/apply/1' }),
      },
    );
    await runtime.start();

    expect(processed).toHaveLength(0);
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('apply-type-disabled');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
  });

  it('gates the apply type on the detected method, not the card heuristic', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1', easyApply: true },
    ];
    const { runtime, queue, processed, records } = makeHarness(
      { ok: true, jobs },
      undefined,
      { behavior: { ...makeConfig().behavior, enableExternalApply: false, enableEasyApply: true } },
      {
        detectApply: async () => ({ ok: true, ready: true, applyMethod: 'external', externalApplyUrl: 'https://jobs.example.com/apply/1' }),
      },
    );
    await runtime.start();

    expect(processed).toHaveLength(0);
    expect(records).toHaveLength(1);
    expect(records[0]?.skipReason).toBe('apply-type-disabled');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
  });

  it('runs the full staged flow for an external application', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    let phase = 0;
    const { runtime, driver, queue, records, stages } = makeHarness(
      { ok: true, jobs },
      async () => {
        phase += 1;
        if (phase === 1) {
          return { outcome: { kind: 'skipped', reason: 'External apply' }, platform: 'linkedin', externalApplyUrl: 'https://jobs.example.com/apply/1' };
        }
        return { outcome: { kind: 'submitted' }, platform: 'universal' };
      },
      undefined,
      {
        detectApply: async () => ({
          ok: true,
          ready: true,
          applyMethod: 'external',
          externalApplyUrl: 'https://jobs.example.com/apply/1',
          title: 'Engineer',
          company: 'Acme',
        }),
      },
    );
    await runtime.start();

    expect(driver.navLog).toContain('https://jobs.example.com/apply/1');
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('submitted');
    expect(records[0]?.applyType).toBe('external');
    expect(stages).toEqual(expect.arrayContaining([
      'job-selected',
      'job-opened',
      'job-details-loaded',
      'external-apply-found',
      'external-link-opened',
      'website-loaded',
      'returned-to-queue',
    ]));
    const stats = await queue.stats();
    expect(stats.completed).toBe(1);
  });

  it('recovers via job-card click when direct navigation does not render details', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '42', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/42?position=1' },
    ];
    let cardClicks = 0;
    let allowReady = false;
    const { runtime, driver, records, stages } = makeHarness(
      { ok: true, jobs },
      async () => ({ outcome: { kind: 'submitted' }, platform: 'linkedin' }),
      undefined,
      {
        detectApply: async () => {
          if (!allowReady) return { ok: true, ready: false, applyMethod: 'none' };
          return { ok: true, ready: true, applyMethod: 'easy-apply' };
        },
        clickJobCard: async () => {
          cardClicks += 1;
          allowReady = true;
          return true;
        },
      },
    );
    await runtime.start();

    expect(cardClicks).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('submitted');
    const navLog = driver.navLog;
    const jobIdx = navLog.indexOf('https://linkedin.com/jobs/view/42?position=1');
    expect(jobIdx).toBeGreaterThanOrEqual(0);
    expect(navLog.slice(jobIdx + 1).some((u) => u.includes('linkedin.com/jobs/search'))).toBe(true);
    expect(stages).toContain('job-details-loaded');
  });

  it('logs the exact failed stage and records a navigation-failed skip when details never load', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, records, stages } = makeHarness(
      { ok: true, jobs },
      undefined,
      undefined,
      {
        detectApply: async () => ({ ok: true, ready: false, applyMethod: 'none' }),
        clickJobCard: async () => false,
      },
    );
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('navigation-failed');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
    expect(stages.some((s) => s === 'job-details-loaded')).toBe(true);
  });

  it('skips closed positions with application-closed', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, records, stages } = makeHarness(
      { ok: true, jobs },
      undefined,
      undefined,
      {
        detectApply: async () => ({ ok: true, ready: false, closed: true, applyMethod: 'none' }),
      },
    );
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('application-closed');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
    expect(stages.some((s) => s === 'job-details-loaded')).toBe(true);
  });

  it('logs returned-to-search only once the queue is drained', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, driver, stages } = makeHarness({ ok: true, jobs });
    await runtime.start();

    expect(stages.filter((s) => s === 'returned-to-search')).toHaveLength(1);
    expect(driver.navLog[driver.navLog.length - 1]).toContain('linkedin.com/jobs/search');
  });

  it('records apply type, attempts and duration for submitted jobs', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1', easyApply: true },
    ];
    const { runtime, records } = makeHarness({ ok: true, jobs });
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.applyType).toBe('easy-apply');
    expect(records[0]?.attempts).toBe(1);
    expect(records[0]?.step).toBe('submitted');
    expect(records[0]?.reviewReached).toBe(true);
    expect(records[0]?.submitted).toBe(true);
    expect(typeof records[0]?.durationMs).toBe('number');
  });

  it('maps a skipped outcome to an inferred skip reason', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, records } = makeHarness(
      { ok: true, jobs },
      async () => ({ outcome: { kind: 'skipped', reason: 'No apply method on this page' }, platform: 'linkedin' }),
    );
    await runtime.start();

    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('no-apply-button');
    expect(records[0]?.failureReason).toBe('No apply method on this page');
  });

  it('keeps an explicit skip reason from the content script', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, records } = makeHarness(
      { ok: true, jobs },
      async () => ({
        outcome: { kind: 'skipped', reason: 'External apply — not handled yet' },
        platform: 'linkedin',
        externalApplyUrl: 'https://jobs.example.com/apply/1',
        skipReason: 'external-apply-unsupported',
      }),
    );
    await runtime.start();

    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('external-apply-unsupported');
  });

  it('skips an external redirect when the target platform is disabled', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, queue, records } = makeHarness(
      { ok: true, jobs },
      async () => ({
        outcome: { kind: 'skipped', reason: 'External apply' },
        platform: 'linkedin',
        externalApplyUrl: 'https://jobs.example.com/apply/1',
      }),
      { behavior: { ...makeConfig().behavior, enableUniversal: false } },
    );
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('platform-disabled');
    const stats = await queue.stats();
    expect(stats.skipped).toBe(1);
  });

  it('records a screenshot on failed applications', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, records } = makeHarness(
      { ok: true, jobs },
      async () => ({ outcome: { kind: 'failed', error: 'modal timeout' }, platform: 'linkedin' }),
    );
    await runtime.start();

    expect(records[0]?.status).toBe('error');
    expect(records[0]?.screenshot).toBe('data:image/png;base64,abc');
    expect(records[0]?.step).toBe('error');
  });

  it('emits a submitted result for each completed job', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer A', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
      { jobId: '2', title: 'Engineer B', company: 'Beta', location: 'Remote', url: 'https://linkedin.com/jobs/view/2' },
    ];
    const { runtime, results } = makeHarness({ ok: true, jobs });
    await runtime.start();

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.status === 'submitted')).toBe(true);
    expect(results[0]).toMatchObject({ title: 'Engineer A', company: 'Acme', status: 'submitted' });
  });

  it('emits a skipped result with the reason', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, results } = makeHarness(
      { ok: true, jobs },
      async () => ({ outcome: { kind: 'skipped', reason: 'External apply' }, platform: 'linkedin', externalApplyUrl: 'https://jobs.example.com/apply/1' }),
    );
    await runtime.start();

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ status: 'skipped', reason: 'External apply' });
  });

  it('saves a debug capture when no apply method is detected', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, records, debugCaptures } = makeHarness(
      { ok: true, jobs },
      undefined,
      undefined,
      {
        detectApply: async () => ({
          ok: true,
          ready: true,
          applyMethod: 'none',
          confidence: 0,
          reason: 'no apply button matched',
          detectedButtons: [
            { tag: 'button', text: 'Save', ariaLabel: 'Save', title: '', href: null, className: '', visible: true, disabled: false },
          ],
          domSnapshot: '<div/>',
          title: 'Engineer',
        }),
      },
    );
    await runtime.start();

    expect(records).toHaveLength(1);
    expect(records[0]?.status).toBe('skipped');
    expect(records[0]?.skipReason).toBe('no-apply-button');
    expect(debugCaptures).toHaveLength(1);
    expect(debugCaptures[0]).toMatchObject({
      url: 'https://linkedin.com/jobs/view/1',
      pageTitle: 'Engineer',
      detectedMethod: 'none',
      reason: 'no apply button matched',
      domSnapshot: '<div/>',
    });
    expect(debugCaptures[0]?.candidates).toHaveLength(1);
  });

  it('does not save a debug capture when an apply method is detected', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const { runtime, debugCaptures } = makeHarness({ ok: true, jobs });
    await runtime.start();

    expect(debugCaptures).toHaveLength(0);
  });
});

interface RunCall {
  type: 'begin' | 'end' | 'recordResult' | 'recordQueueSize' | 'recordQueueSnapshot' | 'addTimeline';
  runId?: string;
  status?: string;
  size?: number;
  entry?: unknown;
  items?: unknown[];
}
function fakeRuns(activeRunId = 'run-1'): { calls: RunCall[]; begin: (c: unknown) => Promise<string>; end: (id: string, s: string) => Promise<void>; recordResult: (id: string, s: string) => Promise<void>; recordQueueSize: (id: string, n: number) => Promise<void>; recordQueueSnapshot: (id: string, items: unknown[]) => Promise<void>; addTimeline: (i: unknown) => Promise<void> } {
  const calls: RunCall[] = [];
  return {
    calls,
    begin: async (_config: unknown) => {
      calls.push({ type: 'begin' });
      return activeRunId;
    },
    end: async (runId: string, status: string) => {
      calls.push({ type: 'end', runId, status });
    },
    recordResult: async (runId: string, status: string) => {
      calls.push({ type: 'recordResult', runId, status });
    },
    recordQueueSize: async (runId: string, size: number) => {
      calls.push({ type: 'recordQueueSize', runId, size });
    },
    recordQueueSnapshot: async (runId: string, items: unknown[]) => {
      calls.push({ type: 'recordQueueSnapshot', runId, items });
    },
    addTimeline: async (entry: unknown) => {
      calls.push({ type: 'addTimeline', entry });
    },
  };
}

describe('AgentRuntime run tracking', () => {
  it('begins and ends a run, recording queue size', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const runs = fakeRuns();
    const { runtime, records } = makeHarness({ ok: true, jobs }, defaultProcessJob, undefined, { runs });
    const result = await runtime.start();

    expect(result.ok).toBe(true);
    const begin = runs.calls.find((c) => c.type === 'begin');
    const end = runs.calls.find((c) => c.type === 'end');
    const qsize = runs.calls.find((c) => c.type === 'recordQueueSize');
    expect(begin).toBeDefined();
    expect(end).toMatchObject({ status: 'completed' });
    expect(qsize).toMatchObject({ size: 1 });
  });

  it('records the result status for each processed job', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
      { jobId: '2', title: 'Designer', company: 'Beta', location: 'Remote', url: 'https://linkedin.com/jobs/view/2' },
    ];
    const runs = fakeRuns();
    const { runtime } = makeHarness({ ok: true, jobs }, defaultProcessJob, undefined, { runs });
    await runtime.start();

    const submitted = runs.calls.filter((c) => c.type === 'recordResult' && c.status === 'submitted');
    expect(submitted).toHaveLength(2);
  });

  it('tags tracked records with the run id', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const runs = fakeRuns();
    const { runtime, records } = makeHarness({ ok: true, jobs }, defaultProcessJob, undefined, { runs });
    await runtime.start();

    expect(records[0]?.runId).toBe('run-1');
    expect(records[0]?.runDate).toBeTruthy();
  });

  it('records a failure result and emits a timeline entry on detection failure', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const runs = fakeRuns();
    const { runtime } = makeHarness(
      { ok: true, jobs },
      defaultProcessJob,
      undefined,
      {
        runs,
        detectApply: async () => ({
          ok: true,
          ready: true,
          applyMethod: 'none',
          confidence: 0,
          reason: 'no apply button matched',
          detectedButtons: [],
          domSnapshot: '<div/>',
          title: 'Engineer',
        }),
      },
    );
    await runtime.start();

    expect(runs.calls.some((c) => c.type === 'recordResult' && c.status === 'skipped')).toBe(true);
    expect(runs.calls.some((c) => c.type === 'addTimeline')).toBe(true);
  });

  it('aborts the run (status aborted) on stop', async () => {
    const jobs: QueueItemInput[] = [
      { jobId: '1', title: 'Engineer', company: 'Acme', location: 'Remote', url: 'https://linkedin.com/jobs/view/1' },
    ];
    const runs = fakeRuns();
    const { runtime } = makeHarness(
      { ok: true, jobs },
      () => new Promise<AgentApplyResult>(() => {
        /* never resolves — keeps the agent applying so stop() interrupts */
      }),
      undefined,
      { runs },
    );
    const startP = runtime.start();
    startP.catch(() => {
      /* start rejects when interrupted; expected */
    });
    await new Promise((r) => setTimeout(r, 80));
    await runtime.stop();
    // don't await startP — processJob never resolved
    expect(runs.calls.some((c) => c.type === 'end' && c.status === 'aborted')).toBe(true);
  });
});
