import type { PlatformId, TimelineEntry, TimelineResult } from '@/src/shared/types';
import type { LogEntry } from '@/src/shared/types';
import type { RuntimeEvent } from '@/src/messages/protocol';

export type ReplayStatus = 'submitted' | 'review' | 'skipped' | 'failed' | 'partial' | 'running';

export interface ReplayApplication {
  key: string;
  runId: string;
  jobId?: string;
  company?: string;
  role?: string;
  platform?: PlatformId;
  url?: string;
  startTs: number;
  endTs: number;
  durationMs: number;
  entries: TimelineEntry[];
  status: ReplayStatus;
}

function statusOf(entries: TimelineEntry[]): ReplayStatus {
  const stages = new Set(entries.map((entry) => entry.stage));
  if (stages.has('submitted') || stages.has('application-complete')) return 'submitted';
  if (entries.some((entry) => entry.result === 'failure')) return 'failed';
  if (entries.some((entry) => (entry.action ?? '').toLowerCase().includes('skipped'))) return 'skipped';
  if (stages.has('review-reached')) return 'review';
  return 'partial';
}

function keyOf(entry: TimelineEntry): string {
  return [entry.runId, entry.jobId ?? '', entry.company ?? '', entry.role ?? ''].join('|');
}

export function applicationsFromEntries(entries: TimelineEntry[]): ReplayApplication[] {
  const groups = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }

  const apps: ReplayApplication[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.ts - b.ts);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (!first || !last) continue;
    const running = sorted.some((entry) => entry.result === 'success') && !sorted.some((entry) => entry.result === 'failure');
    apps.push({
      key,
      runId: first.runId,
      jobId: first.jobId,
      company: first.company,
      role: first.role,
      platform: first.platform,
      url: first.url,
      startTs: first.ts,
      endTs: last.ts,
      durationMs: last.ts - first.ts,
      entries: sorted,
      status: running ? 'running' : statusOf(sorted),
    });
  }

  return apps.sort((a, b) => b.startTs - a.startTs);
}

export function eventsForApplication(events: RuntimeEvent[], app: ReplayApplication): RuntimeEvent[] {
  return events
    .filter((event) => {
      if (app.jobId) return event.jobId === app.jobId;
      const company = event.company?.toLowerCase();
      const role = event.role?.toLowerCase();
      const matchesContext =
        company !== undefined && role !== undefined && company === app.company?.toLowerCase() && role === app.role?.toLowerCase();
      return matchesContext || (event.ts >= app.startTs && event.ts <= app.endTs);
    })
    .sort((a, b) => a.ts - b.ts);
}

export function logsForApplication(logs: LogEntry[], app: ReplayApplication): LogEntry[] {
  return logs.filter((entry) => entry.ts >= app.startTs && entry.ts <= app.endTs + 2000).sort((a, b) => a.ts - b.ts);
}

export function replaySummary(app: ReplayApplication): { submitted: number; failed: number; skipped: number; fields: number; captures: number } {
  let submitted = 0;
  let failed = 0;
  let skipped = 0;
  let fields = 0;
  let captures = 0;
  for (const entry of app.entries) {
    if (entry.result === 'success' && (entry.stage === 'submitted' || entry.stage === 'application-complete')) submitted += 1;
    if (entry.result === 'failure') failed += 1;
    if ((entry.action ?? '').toLowerCase().includes('skipped')) skipped += 1;
    if (entry.stage === 'fields-filled') fields += 1;
    if (entry.debug?.screenshot || entry.debug?.domSnapshot) captures += 1;
  }
  return { submitted, failed, skipped, fields, captures };
}
