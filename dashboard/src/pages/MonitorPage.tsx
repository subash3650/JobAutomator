import { useEffect, useMemo, useState } from 'react';
import { Activity, Gauge, ListOrdered, Radar, Timer, Zap } from 'lucide-react';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { useQueue } from '@/dashboard/src/hooks/useQueue';
import { useEvents } from '@/dashboard/src/hooks/useEvents';
import { useDomSurface } from '@/dashboard/src/hooks/useDomSurface';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { StatCard } from '@/dashboard/src/components/StatCard';
import { PhaseBadge } from '@/dashboard/src/components/LevelBadge';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Card } from '@/dashboard/src/components/ui/card';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { EmptyState } from '@/dashboard/src/components/JsonView';
import { cn, formatDuration } from '@/dashboard/src/lib/utils';
import { PendingPanel } from '@/dashboard/src/components/PendingPanel';
import type { RuntimeEvent } from '@/src/messages/protocol';

const OUTCOME_KINDS = new Set(['application-submitted', 'skipped', 'failed']);

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function MonitorPage() {
  const agent = useAgentState();
  const { items } = useQueue();
  const { events } = useEvents();
  const { surface } = useDomSurface(1500);
  const now = useNow(1000);

  const state = agent?.state;
  const run = agent?.run;
  const queue = agent?.queue;

  const elapsedMs = run?.startedAt ? now - run.startedAt : 0;

  const throughput = useMemo(() => {
    const windowStart = now - 60_000;
    const outcomes = events.filter((event) => OUTCOME_KINDS.has(event.kind) && event.ts >= windowStart);
    const byKind: Record<string, number> = {};
    for (const event of outcomes) byKind[event.kind] = (byKind[event.kind] ?? 0) + 1;
    return {
      perMinute: outcomes.length,
      submitted: byKind['application-submitted'] ?? 0,
      skipped: byKind['skipped'] ?? 0,
      failed: byKind['failed'] ?? 0,
    };
  }, [events, now]);

  const recentActivity = useMemo(() => {
    const outcomeKinds = ['job-selected', 'job-opened', 'application-submitted', 'skipped', 'failed', 'recovery', 'retry', 'review-reached', 'fields-filled', 'modal-opened'];
    return events.filter((event) => outcomeKinds.includes(event.kind)).slice(0, 14);
  }, [events]);

  const lastResults = useMemo(() => {
    const results: RuntimeEvent[] = [];
    const seen = new Set<string>();
    for (const event of events) {
      if (!OUTCOME_KINDS.has(event.kind)) continue;
      if (seen.has(event.kind)) continue;
      seen.add(event.kind);
      results.push(event);
      if (results.length === 3) break;
    }
    return results;
  }, [events]);

  const queueCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1;
    return counts;
  }, [items]);

  const distribution = [
    { status: 'pending', count: queueCounts['pending'] ?? 0, className: 'bg-muted-foreground' },
    { status: 'running', count: queueCounts['running'] ?? 0, className: 'bg-ai' },
    { status: 'retry', count: queueCounts['retry'] ?? 0, className: 'bg-info' },
    { status: 'completed', count: queueCounts['completed'] ?? 0, className: 'bg-success' },
    { status: 'skipped', count: queueCounts['skipped'] ?? 0, className: 'bg-warning' },
    { status: 'failed', count: queueCounts['failed'] ?? 0, className: 'bg-destructive' },
  ];
  const totalQueue = items.length || 1;

  return (
    <div>
      <PageHeader title="Runtime Monitor" description="Live queue and runtime telemetry">
        <Badge variant={agent?.ok ? 'success' : 'destructive'}>{agent?.ok ? 'reachable' : 'unreachable'}</Badge>
        <PhaseBadge phase={state?.phase ?? 'idle'} />
      </PageHeader>

      {state?.phase === 'paused' && agent?.lastResult?.action && agent.lastResult.status === 'pending' && (
        <div className="px-5 pb-3">
          <PendingPanel
            jobTitle={agent.lastResult.title}
            company={agent.lastResult.company}
            action={agent.lastResult.action}
          />
        </div>
      )}

      <div className="grid grid-cols-5 gap-3 px-5">
        <StatCard label="Phase" value={<PhaseBadge phase={state?.phase ?? 'idle'} />} accent="info" />
        <StatCard label="Run elapsed" value={<span className="tabular-nums">{formatDuration(elapsedMs)}</span>} accent="ai" sub={run?.id} />
        <StatCard label="Stage" value={<span className="truncate text-xs">{agent?.stage?.stage ?? 'unknown'}</span>} />
        <StatCard label="Processed / min" value={throughput.perMinute} accent={throughput.perMinute > 0 ? 'success' : undefined} />
        <StatCard label="Queue total" value={queue?.total ?? items.length} accent="warning" sub={`${queue?.pending ?? 0} pending`} />
      </div>

      <div className="grid grid-cols-3 gap-3 px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Radar className="mr-1 inline h-3.5 w-3.5" /> Runtime
            </Card.Title>
            <Badge variant={state?.active ? 'success' : 'secondary'}>{state?.active ? 'active' : 'idle'}</Badge>
          </Card.Header>
          <Card.Content className="space-y-2">
            <Row label="Session" value={<span className="mono text-xs">{state?.sessionId ? state.sessionId.slice(0, 20) : '—'}</span>} />
            <Row label="Window / Tab" value={<span className="mono text-xs">{state?.windowId ?? '—'} / {state?.tabId ?? '—'}</span>} />
            <Row label="Current URL" value={<span className="mono truncate text-[11px]">{state?.currentUrl ?? '—'}</span>} />
            <Row label="Current job" value={<span className="truncate text-xs">{agent?.currentJob ? `${agent.currentJob.title} @ ${agent.currentJob.company}` : '—'}</span>} />
            {agent?.currentJob ? (
              <Row
                label="Attempt"
                value={
                  <span className="tabular-nums text-xs">
                    {agent.currentJob.attempt}/{agent.currentJob.maxAttempts}
                  </span>
                }
              />
            ) : null}
            <Row label="DOM hash" value={<span className="mono text-xs text-success">{surface?.hash ?? '—'}</span>} />
          </Card.Content>
        </Card>

        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Gauge className="mr-1 inline h-3.5 w-3.5" /> Throughput
            </Card.Title>
            <Badge variant="info">last 60s</Badge>
          </Card.Header>
          <Card.Content className="space-y-2">
            <div className="flex items-end gap-2">
              <span className="text-3xl font-semibold tabular-nums leading-none text-foreground">{throughput.perMinute}</span>
              <span className="pb-0.5 text-[11px] text-muted-foreground">outcomes / min</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <MiniStat label="Submitted" value={throughput.submitted} accent="success" />
              <MiniStat label="Skipped" value={throughput.skipped} accent="warning" />
              <MiniStat label="Failed" value={throughput.failed} accent="destructive" />
            </div>
          </Card.Content>
        </Card>

        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <ListOrdered className="mr-1 inline h-3.5 w-3.5" /> Queue distribution
            </Card.Title>
            <Badge variant="secondary">{items.length} items</Badge>
          </Card.Header>
          <Card.Content className="space-y-2">
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-secondary">
              {distribution.map((part) =>
                part.count > 0 ? (
                  <div
                    key={part.status}
                    className={cn('h-full', part.className)}
                    style={{ width: `${(part.count / totalQueue) * 100}%` }}
                    title={`${part.status}: ${part.count}`}
                  />
                ) : null,
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {distribution.map((part) => (
                <div key={part.status} className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className={cn('h-2 w-2 rounded-full', part.className)} /> {part.status}
                  </span>
                  <span className="tabular-nums text-foreground">{part.count}</span>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card className="overflow-hidden">
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Zap className="mr-1 inline h-3.5 w-3.5" /> Activity monitor
            </Card.Title>
            <Badge variant="success">live</Badge>
          </Card.Header>
          {recentActivity.length === 0 ? (
            <Card.Content>
              <EmptyState icon={<Activity className="h-8 w-8" />} title="No activity yet" hint="Start the agent and job events will stream here." />
            </Card.Content>
          ) : (
            <ScrollArea className="h-64 w-full">
              <div className="flex flex-col">
                {recentActivity.map((event) => (
                  <div key={event.id} className="flex items-center gap-2 border-b px-4 py-1.5">
                    <span className="mono shrink-0 text-[10px] text-muted-foreground">
                      {new Date(event.ts).toLocaleTimeString([], { hour12: false })}
                    </span>
                    <Badge variant={outcomeBadge(event.kind)} className="shrink-0 px-1.5 py-0 text-[10px]">
                      {event.kind}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-[11px]">{event.label}</span>
                    {event.role && event.company ? (
                      <span className="shrink-0 truncate text-[11px] text-muted-foreground">
                        {event.role} @ {event.company}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </Card>

        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Timer className="mr-1 inline h-3.5 w-3.5" /> Latest outcomes
            </Card.Title>
            <Badge variant="secondary">{events.length} events buffered</Badge>
          </Card.Header>
          <Card.Content>
            {lastResults.length === 0 ? (
              <EmptyState icon={<Timer className="h-8 w-8" />} title="No outcomes yet" />
            ) : (
              <div className="flex flex-col">
                {lastResults.map((event) => (
                  <div key={event.id} className="flex items-center gap-2 border-b px-1 py-2 last:border-b-0">
                    <Badge variant={outcomeBadge(event.kind)} className="w-28 shrink-0 justify-center">
                      {event.kind === 'application-submitted' ? 'submitted' : event.kind}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs text-foreground">{event.label}</div>
                      {event.role && event.company ? (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {event.role} @ {event.company}
                        </div>
                      ) : null}
                    </div>
                    <span className="mono shrink-0 text-[11px] text-muted-foreground">
                      {new Date(event.ts).toLocaleTimeString([], { hour12: false })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}

function outcomeBadge(kind: string): 'success' | 'warning' | 'destructive' | 'info' | 'outline' {
  if (kind === 'application-submitted') return 'success';
  if (kind === 'skipped') return 'warning';
  if (kind === 'failed') return 'destructive';
  if (kind === 'recovery' || kind === 'retry') return 'warning';
  if (kind === 'job-selected' || kind === 'job-opened' || kind === 'modal-opened' || kind === 'review-reached' || kind === 'fields-filled') return 'info';
  return 'outline';
}

function MiniStat({ label, value, accent }: { label: string; value: number; accent?: 'success' | 'warning' | 'destructive' | 'ai' | 'info' }) {
  const color =
    accent === 'success'
      ? 'text-success'
      : accent === 'warning'
        ? 'text-warning'
        : accent === 'destructive'
          ? 'text-destructive'
          : accent === 'ai'
            ? 'text-ai'
            : accent === 'info'
              ? 'text-info'
              : 'text-foreground';
  return (
    <div className="rounded-md border bg-background/50 px-2 py-1.5 text-center">
      <div className={cn('text-lg font-semibold leading-none tabular-nums', color)}>{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-xs text-foreground">{value}</span>
    </div>
  );
}
