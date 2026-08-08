import { useState } from 'react';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { sendCommand } from '@/dashboard/src/services/agent';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { StatCard } from '@/dashboard/src/components/StatCard';
import { PhaseBadge } from '@/dashboard/src/components/LevelBadge';
import { Card } from '@/dashboard/src/components/ui/card';
import { Button } from '@/dashboard/src/components/ui/button';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Separator } from '@/dashboard/src/components/ui/separator';
import { EmptyState } from '@/dashboard/src/components/JsonView';
import { formatDateTime, formatDuration, truncate } from '@/dashboard/src/lib/utils';

export default function OverviewPage() {
  const agent = useAgentState();
  const [busy, setBusy] = useState(false);

  const state = agent?.state;
  const queue = agent?.queue;
  const run = agent?.run;

  const active = !!state?.active;
  const paused = state?.phase === 'paused';

  const runCommand = async (command: 'start' | 'pause' | 'resume' | 'stop'): Promise<void> => {
    setBusy(true);
    try {
      await sendCommand(command);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Overview"
        description={state?.currentUrl ? truncate(state.currentUrl, 90) : 'Agent not active'}
      >
        <PhaseBadge phase={state?.phase ?? 'idle'} />
      </PageHeader>

      <div className="grid grid-cols-4 gap-3 px-5">
        <StatCard label="Queue Total" value={queue?.total ?? 0} accent="info" sub={`${queue?.pending ?? 0} pending`} />
        <StatCard label="Applied" value={queue?.completed ?? 0} accent="success" sub={`${queue?.retry ?? 0} retrying`} />
        <StatCard label="Skipped" value={queue?.skipped ?? 0} accent="warning" />
        <StatCard label="Failed" value={queue?.failed ?? 0} accent="destructive" />
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Agent Status</Card.Title>
            <Card.Description>Live state of the background runtime</Card.Description>
          </Card.Header>
          <Card.Content className="space-y-2">
            <Row label="Phase" value={<PhaseBadge phase={state?.phase ?? 'idle'} />} />
            <Row label="Session" value={<span className="mono text-xs">{state?.sessionId ? truncate(state.sessionId, 16) : '-'}</span>} />
            <Row label="Run" value={run ? <Badge variant="info">{run.id}</Badge> : <Badge variant="secondary">no active run</Badge>} />
            <Row label="URL" value={<span className="mono text-xs">{state?.currentUrl ? truncate(state.currentUrl, 60) : '-'}</span>} />
            <Row
              label="Heartbeat"
              value={
                state?.lastHeartbeat ? (
                  <span className="mono text-xs">{formatDateTime(state.lastHeartbeat)}</span>
                ) : (
                  '-'
                )
              }
            />
            {state?.lastError ? <Row label="Last error" value={<span className="text-xs text-destructive">{state.lastError}</span>} /> : null}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Run Progress</Card.Title>
            <Card.Description>{run ? formatDuration(Date.now() - run.startedAt) : 'Waiting for a run to start'}</Card.Description>
          </Card.Header>
          <Card.Content className="space-y-2">
            {run ? (
              <>
                <Row label="Applied" value={<span className="tabular-nums">{run.stats.applied}</span>} />
                <Row label="Skipped" value={<span className="tabular-nums">{run.stats.skipped}</span>} />
                <Row label="Failed" value={<span className="tabular-nums">{run.stats.failed}</span>} />
                <Row label="Review" value={<span className="tabular-nums">{run.stats.review}</span>} />
                <Row label="Processed" value={<span className="tabular-nums">{run.stats.processed}/{run.stats.queueTotal}</span>} />
                <ProgressBar value={run.stats.processed} max={Math.max(run.stats.queueTotal, 1)} />
              </>
            ) : (
              <EmptyState title="No active run" hint="Start the agent to begin collecting and applying." />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="px-5 pt-3">
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Current Job</Card.Title>
            <Card.Description>The queue item the agent is processing right now</Card.Description>
          </Card.Header>
          <Card.Content>
            {agent?.currentJob ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{agent.currentJob.title}</span>
                  <span className="text-xs text-muted-foreground">@ {agent.currentJob.company}</span>
                  <Badge variant={agent.currentJob.easyApply ? 'ai' : 'secondary'}>
                    {agent.currentJob.applyType ?? (agent.currentJob.easyApply ? 'easy-apply' : 'external')}
                  </Badge>
                </div>
                {agent.progress ? (
                  <div>
                    <div className="text-xs text-muted-foreground">{agent.progress.stepLabel}</div>
                    <ProgressBar
                      value={agent.progress.fieldsFilled}
                      max={Math.max(agent.progress.fieldsTotal, 1)}
                      className="mt-1"
                    />
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {agent.progress.fieldsFilled}/{agent.progress.fieldsTotal} fields
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <EmptyState title="No job in flight" hint="The agent will show the current application here." />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="px-5 pt-4">
        <Separator className="mb-4" />
        <div className="flex items-center gap-2">
          <Button onClick={() => void runCommand('start')} disabled={busy || active} variant="default">
            <Play /> Start
          </Button>
          <Button onClick={() => void runCommand('pause')} disabled={busy || !active || paused} variant="secondary">
            <Pause /> Pause
          </Button>
          <Button onClick={() => void runCommand('resume')} disabled={busy || !paused} variant="secondary">
            <RotateCcw /> Resume
          </Button>
          <Button onClick={() => void runCommand('stop')} disabled={busy || !active} variant="destructive">
            <Square /> Stop
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate">{value}</span>
    </div>
  );
}

function ProgressBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-secondary ${className ?? ''}`}>
      <div className="h-full rounded-full bg-info transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
