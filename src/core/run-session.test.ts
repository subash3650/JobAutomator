import { describe, expect, it } from 'vitest';
import { RunSessionManager, timelineToCsv, debugReportToJson, buildRunId } from '@/src/core/run-session';
import { KEYS } from '@/src/shared/keys';
import type { AgentConfig, RunSession, TimelineEntry } from '@/src/shared/types';
import { AGENT_CONFIG_FIXTURE } from '@/src/core/__fixtures__';
import type { KVStore } from '@/src/agent/types';

function memoryStore(): KVStore {
  const map = new Map<string, unknown>();
  return {
    async get<T,>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      map.set(key, value);
    },
  };
}

describe('RunSessionManager', () => {
  it('begins a run with a date-prefixed id and active status', async () => {
    const manager = new RunSessionManager(memoryStore());
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, 'resume.pdf');
    expect(run.id).toMatch(/^\d{4}-\d{2}-\d{2}-\d{3}$/);
    expect(run.status).toBe('active');
    expect(run.config.resume).toBe('resume.pdf');
    expect(run.config.keywords).toEqual(['software', 'engineer']);
    expect(run.stats).toMatchObject({ applied: 0, skipped: 0, failed: 0, review: 0, processed: 0, queueTotal: 0 });
    const active = await manager.getActiveRun();
    expect(active?.id).toBe(run.id);
  });

  it('increments the per-day run counter', async () => {
    const manager = new RunSessionManager(memoryStore());
    const a = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    const b = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    const aN = Number(a.id.split('-')[3]);
    const bN = Number(b.id.split('-')[3]);
    expect(bN).toBe(aN + 1);
    expect(b.id).not.toBe(a.id);
  });

  it('records results and increments stats', async () => {
    const manager = new RunSessionManager(memoryStore());
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.recordResult(run.id, 'submitted');
    await manager.recordResult(run.id, 'skipped');
    await manager.recordResult(run.id, 'failed');
    await manager.recordResult(run.id, 'submitted');
    const updated = await manager.getRun(run.id);
    expect(updated?.stats).toMatchObject({ applied: 2, skipped: 1, failed: 1, processed: 4 });
  });

  it('records queue size', async () => {
    const manager = new RunSessionManager(memoryStore());
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.recordQueueSize(run.id, 27);
    const updated = await manager.getRun(run.id);
    expect(updated?.stats.queueTotal).toBe(27);
  });

  it('ends a run and computes duration', async () => {
    const manager = new RunSessionManager(memoryStore());
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.endRun(run.id, 'completed');
    const ended = await manager.getRun(run.id);
    expect(ended?.status).toBe('completed');
    expect(ended?.endedAt).toBeTruthy();
    expect(ended?.durationMs).toBe(ended?.endedAt! - ended?.startedAt!);
    expect(await manager.getActiveRun()).toBeNull();
  });

  it('only records timeline when debug is enabled', async () => {
    const manager = new RunSessionManager(memoryStore());
    await manager.setDebugEnabled(true);
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.addTimeline({ stage: 'session-started', action: 'run start', jobId: 'j1' });
    await manager.setDebugEnabled(false);
    await manager.addTimeline({ stage: 'jobs-collected', action: '5 jobs' });
    const timeline = await manager.timelineFor(run.id);
    expect(timeline).toHaveLength(1);
    expect(timeline[0]?.stage).toBe('session-started');
    expect(timeline[0]?.runId).toBe(run.id);
  });

  it('archives runs older than 7 days and purges their timeline', async () => {
    const store = memoryStore();
    const manager = new RunSessionManager(store);
    await manager.setDebugEnabled(true);
    const old = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.addTimeline({ stage: 'session-started', action: 'old start' });
    await manager.endRun(old.id, 'completed');

    const runs = await manager.list();
    const target = runs.find((r) => r.id === old.id)!;
    target.startedAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    await store.set(KEYS.runs, runs);

    const archived = await manager.prune();
    expect(archived).toBeGreaterThanOrEqual(1);
    const stored = await manager.getRun(old.id);
    expect(stored?.archived).toBe(true);
    expect(stored?.status).toBe('completed');
    expect((await manager.timelineFor(old.id)).length).toBe(0);

    const fresh = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.addTimeline({ stage: 'session-started', action: 'fresh start' });
    expect((await manager.timelineFor(fresh.id)).map((e) => e.action)).toEqual(['fresh start']);
  });

  it('lists runs newest first', async () => {
    const manager = new RunSessionManager(memoryStore());
    const a = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    const b = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    const list = await manager.list();
    expect(list[0]?.id).toBe(b.id);
    expect(list[1]?.id).toBe(a.id);
  });

  it('timelineFor with no runId returns all (sorted)', async () => {
    const manager = new RunSessionManager(memoryStore());
    await manager.setDebugEnabled(true);
    const run = await manager.beginRun(AGENT_CONFIG_FIXTURE, null);
    await manager.addTimeline({ stage: 'session-started', action: 'start' });
    const all = await manager.timelineFor();
    expect(all.length).toBe(1);
    expect(all[0]?.runId).toBe(run.id);
  });
});

describe('run helpers', () => {
  it('timelineToCsv produces a header + rows', () => {
    const entries: TimelineEntry[] = [
      {
        id: 'e1',
        ts: 1000,
        elapsedMs: 5000,
        runId: '2026-01-02-001',
        stage: 'session-started',
        result: 'info',
        jobId: 'j1',
        company: 'Acme',
        role: 'Engineer',
        platform: 'linkedin',
        url: 'https://example.com',
      },
    ];
    const csv = timelineToCsv(entries);
    expect(csv.split('\n')[0]).toContain('Stage,Action,Result');
    expect(csv).toContain('session-started');
    expect(csv).toContain('Acme');
    expect(csv).toContain('Engineer');
    expect(csv).toContain('linkedin');
  });

  it('debugReportToJson includes runs and timeline', () => {
    const config: AgentConfig = AGENT_CONFIG_FIXTURE;
    const run: RunSession = {
      id: buildRunId([], 0),
      startedAt: 0,
      status: 'completed',
      config: {
        keywords: [...config.search.keywords],
        locations: [...config.search.locations],
        resume: null,
        easyApplyOnly: false,
        maxJobsToCollect: 10,
      },
      stats: { applied: 1, skipped: 2, failed: 3, review: 0, processed: 6, queueTotal: 6 },
    };
    const entries: TimelineEntry[] = [
      { id: 'e1', ts: 0, elapsedMs: 0, runId: run.id, stage: 'session-started', result: 'info' },
    ];
    const report = debugReportToJson([run], entries, run.id);
    const parsed = JSON.parse(report);
    expect(parsed.runs[0].id).toBe(run.id);
    expect(parsed.runs[0].stats.applied).toBe(1);
    expect(parsed.timeline).toHaveLength(1);
  });
});
