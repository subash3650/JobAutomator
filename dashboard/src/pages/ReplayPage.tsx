import { useEffect, useMemo, useState } from 'react';
import { History, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { useTimeline } from '@/dashboard/src/hooks/useTimeline';
import { useEvents } from '@/dashboard/src/hooks/useEvents';
import { useLogs } from '@/dashboard/src/hooks/useLogs';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Button } from '@/dashboard/src/components/ui/button';
import { Card } from '@/dashboard/src/components/ui/card';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { EmptyState } from '@/dashboard/src/components/JsonView';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/dashboard/src/components/ui/select';
import { cn, formatDuration, formatTime } from '@/dashboard/src/lib/utils';
import {
  applicationsFromEntries,
  eventsForApplication,
  logsForApplication,
  type ReplayStatus,
} from '@/dashboard/src/services/replay';

const STATUS_VARIANT: Record<ReplayStatus, 'success' | 'warning' | 'outline' | 'destructive' | 'info'> = {
  submitted: 'success',
  review: 'warning',
  skipped: 'outline',
  failed: 'destructive',
  partial: 'info',
  running: 'info',
};

export default function ReplayPage() {
  const { entries, runs } = useTimeline();
  const { events } = useEvents();
  const { entries: logs } = useLogs();
  const [appKey, setAppKey] = useState<string>('');

  const applications = useMemo(() => applicationsFromEntries(entries), [entries]);
  const app = useMemo(() => applications.find((a) => a.key === appKey) ?? applications[0] ?? null, [applications, appKey]);

  const [revealed, setRevealed] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setRevealed(0);
    setPlaying(false);
  }, [app?.key]);

  useEffect(() => {
    if (!playing) return;
    if (!app || revealed >= app.entries.length) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setRevealed((count) => count + 1), 420);
    return () => window.clearTimeout(timer);
  }, [playing, revealed, app]);

  const appEvents = useMemo(() => (app ? eventsForApplication(events, app) : []), [events, app]);
  const appLogs = useMemo(() => (app ? logsForApplication(logs, app) : []), [logs, app]);

  return (
    <div>
      <PageHeader
        title="Application Replay"
        description={app ? `${app.role ?? 'Job'} @ ${app.company ?? '—'} · ${app.runId}` : 'Replay what the agent did for a past application'}
      >
        <Badge variant="info">{applications.length} applications</Badge>
      </PageHeader>

      <div className="px-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Application</span>
          <Select value={app?.key ?? ''} onValueChange={setAppKey}>
            <SelectTrigger className="w-[360px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {applications.map((candidate) => (
                <SelectItem key={candidate.key} value={candidate.key}>
                  {candidate.role ?? '—'} @ {candidate.company ?? '—'} · {candidate.runId} · {candidate.status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!app ? (
          <Card>
            <Card.Content>
              <EmptyState
                icon={<History className="h-10 w-10" />}
                title="No applications to replay"
                hint="Enable the debug timeline (Settings → Agent) and run the agent — each job it processes becomes a replayable application."
              />
            </Card.Content>
          </Card>
        ) : (
          <>
            <Card>
              <Card.Header className="flex-row items-center justify-between">
                <div>
                  <Card.Title className="text-sm">
                    {app.role ?? 'Unknown role'} @ {app.company ?? 'Unknown company'}
                  </Card.Title>
                  <Card.Description>
                    {app.url ? (
                      <a href={app.url} target="_blank" rel="noreferrer" className="mono text-[11px] hover:underline">
                        {app.url}
                      </a>
                    ) : (
                      'no url captured'
                    )}
                  </Card.Description>
                </div>
                <Badge variant={STATUS_VARIANT[app.status]}>{app.status}</Badge>
              </Card.Header>
              <Card.Content>
                <div className="grid grid-cols-2 gap-3">
                  <ReplayMeta label="Run" value={<span className="mono">{app.runId}</span>} />
                  <ReplayMeta label="Platform" value={app.platform ?? '—'} />
                  <ReplayMeta label="Started" value={formatTime(app.startTs)} />
                  <ReplayMeta label="Duration" value={formatDuration(app.durationMs)} />
                  <ReplayMeta label="Stages" value={`${app.entries.length}`} />
                  <ReplayMeta
                    label="Events / Logs"
                    value={`${appEvents.length} / ${appLogs.length}`}
                  />
                </div>
              </Card.Content>
            </Card>

            <div className="mt-3">
              <Card>
                <Card.Header className="flex-row items-center justify-between">
                  <Card.Title className="text-sm">Replay</Card.Title>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-[11px] text-muted-foreground">
                      {Math.min(revealed, app.entries.length)}/{app.entries.length}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setPlaying((value) => !value)} disabled={revealed >= app.entries.length && !playing}>
                      {playing ? <Pause /> : <Play />} {playing ? 'Pause' : 'Play'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setRevealed((count) => Math.min(count + 1, app.entries.length))}>
                      <StepForward /> Step
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPlaying(false);
                        setRevealed(0);
                      }}
                    >
                      <RotateCcw /> Reset
                    </Button>
                  </div>
                </Card.Header>
                <Card.Content>
                  {app.entries.length === 0 ? (
                    <EmptyState icon={<History className="h-8 w-8" />} title="No stage entries" />
                  ) : (
                    <div className="relative flex flex-col">
                      {app.entries.slice(0, revealed).map((entry, index) => (
                        <div key={entry.id} className="relative flex gap-2 pb-1">
                          <div className="flex flex-col items-center">
                            <div
                              className={cn(
                                'mt-1 h-2 w-2 shrink-0 rounded-full',
                                entry.result === 'success'
                                  ? 'bg-success'
                                  : entry.result === 'failure'
                                    ? 'bg-destructive'
                                    : 'bg-muted-foreground',
                              )}
                            />
                            {index < app.entries.length - 1 ? <div className="w-px flex-1 bg-border" /> : null}
                          </div>
                          <div className="min-w-0 flex-1 pb-2">
                            <ReplayStage entry={entry} />
                          </div>
                        </div>
                      ))}
                      {revealed < app.entries.length ? (
                        <div className="text-[11px] italic text-muted-foreground">
                          {playing ? 'Replaying…' : `${app.entries.length - revealed} more stages — press Play or Step`}
                        </div>
                      ) : null}
                    </div>
                  )}
                </Card.Content>
              </Card>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <Card>
                <Card.Header className="flex-row items-center justify-between">
                  <Card.Title className="text-sm">Runtime events</Card.Title>
                  <Badge variant="secondary">{appEvents.length}</Badge>
                </Card.Header>
                <Card.Content>
                  {appEvents.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      No events buffered for this application (event ring is capped at the last 500).
                    </div>
                  ) : (
                    <ScrollArea className="h-56 w-full rounded-md border">
                      <div className="flex flex-col">
                        {appEvents.map((event) => (
                          <div key={event.id} className="flex items-start gap-2 border-b px-3 py-1.5">
                            <span className="mono shrink-0 pt-px text-[11px] text-muted-foreground">
                              {new Date(event.ts).toLocaleTimeString([], { hour12: false })}
                            </span>
                            <span className="mono shrink-0 text-[10px] uppercase text-muted-foreground">{event.kind}</span>
                            <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">{event.label}</span>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </Card.Content>
              </Card>
              <Card>
                <Card.Header className="flex-row items-center justify-between">
                  <Card.Title className="text-sm">Logs in window</Card.Title>
                  <Badge variant="secondary">{appLogs.length}</Badge>
                </Card.Header>
                <Card.Content>
                  {appLogs.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">No log entries in this application window.</div>
                  ) : (
                    <ScrollArea className="h-56 w-full rounded-md border">
                      <div className="flex flex-col">
                        {appLogs.slice(-200).map((entry, index) => (
                          <div key={`${entry.ts}-${index}`} className="flex items-start gap-2 border-b px-3 py-1.5">
                            <span className="mono shrink-0 pt-px text-[11px] text-muted-foreground">
                              {new Date(entry.ts).toLocaleTimeString([], { hour12: false })}
                            </span>
                            <span className="mono shrink-0 pt-px text-[10px] uppercase text-muted-foreground">{entry.level}</span>
                            <span className="mono min-w-0 flex-1 truncate text-[11px] text-foreground">{entry.message}</span>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </Card.Content>
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ReplayMeta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-xs text-foreground">{value}</span>
    </div>
  );
}

function ReplayStage({ entry }: { entry: import('@/src/shared/types').TimelineEntry }) {
  const hasDebug = Boolean(entry.debug?.screenshot || entry.debug?.domSnapshot);
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="mono w-16 shrink-0 text-[11px] text-muted-foreground">{formatTime(entry.ts)}</span>
        <span className="mono w-10 shrink-0 text-[10px] text-muted-foreground">+{entry.elapsedMs}ms</span>
        <span
          className={cn(
            'shrink-0 text-[11px] font-medium',
            entry.result === 'success' ? 'text-success' : entry.result === 'failure' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {entry.stage}
        </span>
        {entry.retryCount != null && entry.retryCount > 0 ? <Badge variant="warning">retry {entry.retryCount}</Badge> : null}
        {entry.durationMs != null ? <span className="mono ml-auto shrink-0 text-[11px] text-muted-foreground">{formatDuration(entry.durationMs)}</span> : null}
      </div>
      {entry.action || entry.reason ? (
        <div className="mt-1 truncate text-[11px] text-muted-foreground">{entry.action ?? entry.reason}</div>
      ) : null}
      {hasDebug ? (
        <details className="mt-1">
          <summary className="cursor-pointer text-[10px] text-muted-foreground">
            debug capture · {entry.debug?.screenshot ? 'screenshot' : ''}
            {entry.debug?.screenshot && entry.debug?.domSnapshot ? ' + ' : ''}
            {entry.debug?.domSnapshot ? 'dom' : ''}
          </summary>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {entry.debug?.screenshot ? (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Screenshot</div>
                <img src={entry.debug.screenshot} alt="capture" className="max-h-56 w-full rounded border object-contain" />
              </div>
            ) : null}
            {entry.debug?.domSnapshot ? (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">DOM snapshot</div>
                <pre className="mono max-h-56 overflow-auto rounded bg-muted/40 p-2 text-[10px] leading-relaxed text-muted-foreground">
                  {entry.debug.domSnapshot}
                </pre>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}
