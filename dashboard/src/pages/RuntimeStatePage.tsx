import { useMemo } from 'react';
import { Activity } from 'lucide-react';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { useDomSurface } from '@/dashboard/src/hooks/useDomSurface';
import { useLogs } from '@/dashboard/src/hooks/useLogs';
import { getIntelligenceRecords } from '@/dashboard/src/services/ai';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { PhaseBadge } from '@/dashboard/src/components/LevelBadge';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Card } from '@/dashboard/src/components/ui/card';
import { EmptyState, JsonView } from '@/dashboard/src/components/JsonView';
import { formatDuration } from '@/dashboard/src/lib/utils';

export default function RuntimeStatePage() {
  const agent = useAgentState();
  const { surface } = useDomSurface();
  const { entries } = useLogs();

  const state = agent?.state;

  const latestIntent = useMemo(() => getIntelligenceRecords(entries)[0] ?? null, [entries]);

  const recovery = useMemo(() => {
    const matches = entries.filter((e) => e.message.toLowerCase().includes('recovery'));
    const latest = matches[matches.length - 1];
    return { count: matches.length, latestAt: latest?.ts ?? null, latestMessage: latest?.message ?? null };
  }, [entries]);

  const retry = useMemo(() => {
    const job = agent?.currentJob;
    if (!job) return null;
    return { attempt: job.attempt, maxAttempts: job.maxAttempts, isRetrying: job.attempt > 0 };
  }, [agent]);

  const fields: { label: string; value: React.ReactNode }[] = [
    { label: 'Version', value: state?.version ?? '—' },
    { label: 'Session ID', value: <Mono>{state?.sessionId || '—'}</Mono> },
    { label: 'Active', value: <Badge variant={state?.active ? 'success' : 'secondary'}>{String(state?.active ?? false)}</Badge> },
    { label: 'Phase', value: <PhaseBadge phase={state?.phase ?? 'idle'} /> },
    { label: 'Window / Tab', value: <Mono>{state?.windowId ?? '—'} / {state?.tabId ?? '—'}</Mono> },
    { label: 'Current URL', value: <Mono>{state?.currentUrl || '—'}</Mono> },
    { label: 'Current Job', value: <Mono>{state?.currentJobId ?? '—'}</Mono> },
    { label: 'Resume Point', value: <Mono>{state?.resumePoint || '—'}</Mono> },
    { label: 'Run ID', value: <Mono>{state?.runId ?? '—'}</Mono> },
    { label: 'Config Hash', value: <Mono>{state?.configHash || '—'}</Mono> },
    { label: 'Started', value: state?.startedAt ? formatDuration(Date.now() - state.startedAt) : '—' },
  ];

  return (
    <div>
      <PageHeader
        title="Runtime State"
        description="Snapshot of the background agent runtime"
      >
        <Badge variant={agent?.ok ? 'success' : 'destructive'}>{agent?.ok ? 'reachable' : 'unreachable'}</Badge>
      </PageHeader>

      <div className="grid grid-cols-3 gap-3 px-5">
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Agent</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-1.5">
            {fields.map((field) => (
              <div key={field.label} className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">{field.label}</span>
                <span className="min-w-0 truncate text-xs text-foreground">{field.value}</span>
              </div>
            ))}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Stage & Intent</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-3">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Current stage</div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant="info">{agent?.stage?.stage ?? 'unknown'}</Badge>
                {agent?.stage?.detail ? <span className="truncate text-xs text-muted-foreground">{agent.stage.detail}</span> : null}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Latest intent</div>
              {latestIntent ? (
                <div className="mt-1 space-y-1">
                  <div className="mono text-sm text-ai">{latestIntent.intent}</div>
                  <div className="text-xs text-muted-foreground">
                    confidence {latestIntent.topConfidence != null ? latestIntent.topConfidence.toFixed(2) : '—'} ·{' '}
                    {latestIntent.decision === 'use-intelligence' ? 'intelligence' : 'fallback'}
                  </div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-muted-foreground">No intent captured yet</div>
              )}
            </div>
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Retry & Recovery</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-3">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Current job retries</div>
              <div className="mt-1 text-sm text-foreground">
                {retry ? (
                  <>
                    <span className="tabular-nums">{retry.attempt}</span>
                    <span className="text-muted-foreground">/{retry.maxAttempts}</span>
                    {retry.isRetrying ? <Badge variant="warning" className="ml-2">retrying</Badge> : null}
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Recovery events</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge variant={recovery.count > 0 ? 'warning' : 'secondary'}>{recovery.count}</Badge>
                {recovery.latestMessage ? (
                  <span className="truncate text-[11px] text-muted-foreground" title={recovery.latestMessage}>
                    {recovery.latestMessage}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">none</span>
                )}
              </div>
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Platform & Page</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Platform</span>
              <Badge variant="ai">{surface?.platform ?? '—'}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">State</span>
              <span className="text-xs text-foreground">{surface?.state ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">DOM hash</span>
              <span className="mono text-xs text-success">{surface?.hash ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Signature length</span>
              <span className="tabular-nums text-xs text-foreground">{surface?.signature.length ?? 0}</span>
            </div>
            {surface?.signature ? (
              <div className="mono mt-2 line-clamp-3 rounded-md border bg-background/50 p-2 text-[11px] leading-relaxed text-muted-foreground">
                {surface.signature}
              </div>
            ) : null}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Raw agent state</Card.Title>
          </Card.Header>
          <Card.Content>
            {state ? (
              <JsonView value={state} />
            ) : (
              <EmptyState icon={<Activity className="h-8 w-8" />} title="No agent state yet" />
            )}
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="mono text-xs text-foreground">{children}</span>;
}
