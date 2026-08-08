import type { KVStore } from '@/src/agent/types';
import { createId } from '@/src/core/tracker';
import { localStorageKV } from '@/src/storage';
import { KEYS } from '@/src/shared/keys';
import type {
  AgentConfig,
  AgentResultStatus,
  AgentStage,
  PlatformId,
  RunSession,
  RunStatus,
  TimelineDebugCapture,
  TimelineEntry,
  TimelineResult,
} from '@/src/shared/types';

export const ARCHIVE_DAYS = 7;
const TIMELINE_CAP = 5000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dateToken(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function buildRunId(runs: RunSession[], ts: number): string {
  const prefix = dateToken(ts);
  const today = runs.filter((r) => r.id.startsWith(`${prefix}-`));
  return `${prefix}-${String(today.length + 1).padStart(3, '0')}`;
}

export function runPending(run: RunSession): number {
  return Math.max(0, run.stats.queueTotal - run.stats.processed);
}

export interface TimelineInput {
  stage: AgentStage;
  action?: string;
  result?: TimelineResult;
  reason?: string;
  jobId?: string;
  company?: string;
  role?: string;
  platform?: PlatformId;
  url?: string;
  durationMs?: number;
  retryCount?: number;
  debug?: Partial<TimelineDebugCapture>;
}

export function timelineToCsv(entries: TimelineEntry[]): string {
  const header = [
    'Timestamp',
    'Elapsed (s)',
    'Run ID',
    'Stage',
    'Action',
    'Result',
    'Reason',
    'Job ID',
    'Company',
    'Role',
    'Platform',
    'URL',
    'Duration (s)',
    'Retry Count',
  ];
  const rows = entries.map((e) =>
    [
      new Date(e.ts).toISOString(),
      Math.round(e.elapsedMs / 1000),
      e.runId,
      e.stage,
      e.action ?? '',
      e.result,
      e.reason ?? '',
      e.jobId ?? '',
      e.company ?? '',
      e.role ?? '',
      e.platform ?? '',
      e.url ?? '',
      e.durationMs != null ? Math.round(e.durationMs / 1000) : '',
      e.retryCount ?? '',
    ]
      .map((v) => {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

export function timelineToJson(entries: TimelineEntry[]): string {
  return JSON.stringify(entries, null, 2);
}

export function debugReportToJson(runs: RunSession[], entries: TimelineEntry[], runId?: string): string {
  const target = runId ? runs.filter((r) => r.id === runId) : runs;
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      runCount: target.length,
      runs: target.map((r) => ({
        id: r.id,
        startedAt: new Date(r.startedAt).toISOString(),
        endedAt: r.endedAt ? new Date(r.endedAt).toISOString() : null,
        durationMs: r.durationMs ?? null,
        status: r.status,
        archived: r.archived ?? false,
        config: r.config,
        stats: r.stats,
        pending: runPending(r),
      })),
      timeline: entries,
    },
    null,
    2,
  );
}

export class RunSessionManager {
  private readonly store: KVStore;

  constructor(store?: KVStore) {
    this.store = store ?? localStorageKV;
  }

  private async loadRuns(): Promise<RunSession[]> {
    const raw = await this.store.get<unknown>(KEYS.runs);
    return Array.isArray(raw) ? (raw.filter(isRecord) as unknown as RunSession[]) : [];
  }

  private async saveRuns(runs: RunSession[]): Promise<void> {
    await this.store.set(KEYS.runs, runs);
  }

  private async loadTimeline(): Promise<TimelineEntry[]> {
    const raw = await this.store.get<unknown>(KEYS.timeline);
    return Array.isArray(raw) ? (raw.filter(isRecord) as unknown as TimelineEntry[]) : [];
  }

  private async saveTimeline(entries: TimelineEntry[]): Promise<void> {
    await this.store.set(KEYS.timeline, entries);
  }

  async isDebugEnabled(): Promise<boolean> {
    const raw = await this.store.get<{ enabled?: boolean }>(KEYS.debug);
    return isRecord(raw) && raw.enabled === true;
  }

  async setDebugEnabled(enabled: boolean): Promise<void> {
    await this.store.set(KEYS.debug, { enabled });
  }

  async beginRun(config: AgentConfig, resume: string | null): Promise<RunSession> {
    await this.prune();
    const runs = await this.loadRuns();
    const id = buildRunId(runs, Date.now());
    const run: RunSession = {
      id,
      startedAt: Date.now(),
      status: 'active',
      config: {
        keywords: [...config.search.keywords],
        locations: [...config.search.locations],
        resume,
        easyApplyOnly: config.search.easyApplyOnly,
        maxJobsToCollect: config.search.maxJobsToCollect,
      },
      stats: { applied: 0, skipped: 0, failed: 0, review: 0, processed: 0, queueTotal: 0 },
    };
    runs.unshift(run);
    await this.saveRuns(runs);
    return run;
  }

  async getActiveRun(): Promise<RunSession | null> {
    const runs = await this.loadRuns();
    return runs.find((r) => r.status === 'active') ?? null;
  }

  async getRun(id: string): Promise<RunSession | null> {
    const runs = await this.loadRuns();
    return runs.find((r) => r.id === id) ?? null;
  }

  async endRun(id: string, status: Exclude<RunStatus, 'active'>): Promise<void> {
    const runs = await this.loadRuns();
    const run = runs.find((r) => r.id === id);
    if (!run) return;
    run.status = status;
    run.endedAt = Date.now();
    run.durationMs = run.endedAt - run.startedAt;
    await this.saveRuns(runs);
  }

  async recordResult(runId: string, status: AgentResultStatus): Promise<void> {
    const runs = await this.loadRuns();
    const run = runs.find((r) => r.id === runId);
    if (!run) return;
    const s = run.stats;
    if (status === 'submitted') s.applied += 1;
    else if (status === 'skipped') s.skipped += 1;
    else if (status === 'failed') s.failed += 1;
    else if (status === 'review') s.review += 1;
    s.processed = s.applied + s.skipped + s.failed + s.review;
    await this.saveRuns(runs);
  }

  async recordQueueSize(runId: string, size: number): Promise<void> {
    const runs = await this.loadRuns();
    const run = runs.find((r) => r.id === runId);
    if (!run) return;
    run.stats.queueTotal = size;
    await this.saveRuns(runs);
  }

  async recordQueueSnapshot(runId: string, items: import('@/src/shared/types').QueueItem[]): Promise<void> {
    const runs = await this.loadRuns();
    const run = runs.find((r) => r.id === runId);
    if (!run) return;
    run.queueSnapshot = items;
    await this.saveRuns(runs);
  }

  async addTimeline(input: TimelineInput): Promise<void> {
    if (!(await this.isDebugEnabled())) return;
    const run = await this.getActiveRun();
    if (!run) return;
    const ts = Date.now();
    const entry: TimelineEntry = {
      id: createId(),
      ts,
      elapsedMs: ts - run.startedAt,
      runId: run.id,
      result: input.result ?? 'info',
      stage: input.stage,
      action: input.action,
      reason: input.reason,
      jobId: input.jobId,
      company: input.company,
      role: input.role,
      platform: input.platform,
      url: input.url,
      durationMs: input.durationMs,
      retryCount: input.retryCount,
      debug: input.debug ? (input.debug as TimelineDebugCapture) : undefined,
    };
    const entries = await this.loadTimeline();
    entries.push(entry);
    if (entries.length > TIMELINE_CAP) entries.splice(0, entries.length - TIMELINE_CAP);
    await this.saveTimeline(entries);
  }

  async timelineFor(runId?: string): Promise<TimelineEntry[]> {
    const entries = await this.loadTimeline();
    const sorted = entries.slice().sort((a, b) => a.ts - b.ts);
    return runId ? sorted.filter((e) => e.runId === runId) : sorted;
  }

  async list(): Promise<RunSession[]> {
    const runs = await this.loadRuns();
    return runs.sort((a, b) => b.startedAt - a.startedAt);
  }

  async prune(): Promise<number> {
    const cutoff = Date.now() - ARCHIVE_DAYS * 24 * 60 * 60 * 1000;
    const runs = await this.loadRuns();
    const entries = await this.loadTimeline();
    const archived: string[] = [];
    let changed = false;
    for (const run of runs) {
      if (!run.archived && run.status !== 'active' && run.startedAt < cutoff) {
        run.archived = true;
        run.archivedAt = Date.now();
        archived.push(run.id);
        changed = true;
      }
    }
    if (!changed) return 0;
    if (archived.length) {
      const keep = new Set(archived);
      await this.saveTimeline(entries.filter((e) => !keep.has(e.runId)));
    }
    await this.saveRuns(runs);
    return archived.length;
  }
}
