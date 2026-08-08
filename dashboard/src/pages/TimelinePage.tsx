import { useMemo, useState } from 'react';
import { Route } from 'lucide-react';
import { useTimeline } from '@/dashboard/src/hooks/useTimeline';
import { useTracker } from '@/dashboard/src/hooks/useTracker';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { Badge } from '@/dashboard/src/components/ui/badge';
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
import type { AgentStage, TimelineEntry, TimelineResult } from '@/src/shared/types';

interface PipelineStep {
  key: string;
  label: string;
  stages: AgentStage[];
}

const PIPELINE: PipelineStep[] = [
  { key: 'opened', label: 'Opened', stages: ['job-opened', 'job-details-loaded', 'linkedin-opened', 'search-started', 'search-phrase'] },
  { key: 'apply-method', label: 'Apply Method', stages: ['easy-apply-found', 'easy-apply-clicked', 'waiting-for-modal', 'modal-opened', 'external-apply-found', 'external-link-opened', 'website-loaded'] },
  { key: 'resume', label: 'Resume Uploaded', stages: ['resume-selection', 'resume-upload', 'resume-uploaded'] },
  { key: 'questions', label: 'Answered Questions', stages: ['field-detection', 'fields-filled', 'unknown-fields', 'click-next', 'current-step', 'universal-form-started', 'waiting'] },
  { key: 'review', label: 'Review', stages: ['review-reached', 'submit-button-found'] },
  { key: 'submitted', label: 'Submitted', stages: ['submitted', 'application-complete', 'tracker-saved'] },
];

function pipelineIndexOf(stage: AgentStage): number {
  for (let i = 0; i < PIPELINE.length; i += 1) {
    const step = PIPELINE[i];
    if (step && step.stages.includes(stage)) return i;
  }
  return -1;
}

export default function TimelinePage() {
  const { entries, runs } = useTimeline();
  const { records } = useTracker();
  const [runId, setRunId] = useState<string>('all');

  const entriesForRun = useMemo(() => (runId === 'all' ? entries : entries.filter((e) => e.runId === runId)), [entries, runId]);

  const pipelineCounts = useMemo(() => {
    const counts = new Array<number>(PIPELINE.length).fill(0);
    const maxes = new Array<number>(PIPELINE.length).fill(0);
    for (const entry of entriesForRun) {
      const idx = pipelineIndexOf(entry.stage);
      if (idx >= 0) {
        counts[idx] = (counts[idx] ?? 0) + 1;
        maxes[idx] = Math.max(maxes[idx] ?? 0, entry.elapsedMs);
      }
    }
    return counts.map((count, i) => ({ count, lastAtMs: maxes[i] ?? 0 }));
  }, [entriesForRun]);

  const latestResult = useMemo(() => {
    const active = runs.find((r) => r.status === 'active');
    if (runId === 'all' && active) return active;
    return runs.find((r) => r.id === runId) ?? null;
  }, [runs, runId]);

  const todayStats = useMemo(() => {
    const counts: { submitted: number; review: number; skipped: number; failed: number } = { submitted: 0, review: 0, skipped: 0, failed: 0 };
    for (const record of records) {
      if (record.status === 'submitted') counts.submitted += 1;
      else if (record.status === 'pending') counts.review += 1;
      else if (record.status === 'skipped') counts.skipped += 1;
      else if (record.status === 'error') counts.failed += 1;
    }
    return counts;
  }, [records]);

  return (
    <div>
      <PageHeader title="Application Timeline" description={`${entries.length} timeline entries`}>
        <Badge variant="info">{todayStats.submitted} submitted</Badge>
        <Badge variant="warning">{todayStats.review} review</Badge>
        <Badge variant="destructive">{todayStats.failed} failed</Badge>
      </PageHeader>

      <div className="px-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Run</span>
          <Select value={runId} onValueChange={setRunId}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All runs</SelectItem>
              {runs.map((run) => (
                <SelectItem key={run.id} value={run.id}>
                  {run.id} · {run.status} · {run.stats.processed}/{run.stats.queueTotal}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Application pipeline</Card.Title>
            <Card.Description>
              {latestResult
                ? `${latestResult.id} · ${latestResult.status} · processed ${latestResult.stats.processed}/${latestResult.stats.queueTotal}`
                : 'No run selected'}
            </Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="flex items-center gap-1">
              {PIPELINE.map((step, index) => {
                const pc = pipelineCounts[index] ?? { count: 0, lastAtMs: 0 };
                return (
                  <div key={step.key} className="flex flex-1 items-center gap-1">
                    <div className="flex-1">
                      <div
                        className={cn(
                          'flex h-9 items-center justify-center rounded-md border text-[11px] font-medium transition-colors',
                          pc.count > 0
                            ? 'border-info/40 bg-info/15 text-info'
                            : 'border-border bg-background/40 text-muted-foreground',
                        )}
                      >
                        {step.label}
                      </div>
                      <div className="mt-1 text-center text-[10px] text-muted-foreground">
                        {pc.count > 0 ? `${pc.count} · last ${formatDuration(pc.lastAtMs)}` : '—'}
                      </div>
                    </div>
                    {index < PIPELINE.length - 1 ? <div className="w-4 shrink-0 text-muted-foreground">→</div> : null}
                  </div>
                );
              })}
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="px-5 pt-3">
        <Card className="overflow-hidden">
          <Card.Header>
            <Card.Title className="text-sm">Stage entries</Card.Title>
            <Card.Description>Every agent stage emitted during the selected run(s)</Card.Description>
          </Card.Header>
          {entriesForRun.length === 0 ? (
            <EmptyState
              icon={<Route className="h-10 w-10" />}
              title="No timeline entries"
              hint="Enable the debug timeline (Settings → Agent) and run the agent to populate the timeline."
            />
          ) : (
            <ScrollArea className="h-[420px]">
              <div className="flex flex-col">
                {entriesForRun.map((entry) => (
                  <TimelineRow key={entry.id} entry={entry} />
                ))}
              </div>
            </ScrollArea>
          )}
        </Card>
      </div>
    </div>
  );
}

function TimelineRow({ entry }: { entry: TimelineEntry }) {
  const resultColor: Record<TimelineResult, string> = {
    success: 'text-success',
    failure: 'text-destructive',
    info: 'text-muted-foreground',
  };
  return (
    <div className="flex items-start gap-2 border-b px-4 py-1.5 hover:bg-accent/40">
      <span className="mono w-16 shrink-0 pt-0.5 text-[11px] text-muted-foreground">{formatTime(entry.ts)}</span>
      <span className="mono w-10 shrink-0 pt-0.5 text-[10px] text-muted-foreground">{formatDuration(entry.elapsedMs)}</span>
      <span className={cn('w-14 shrink-0 pt-0.5 text-[11px]', resultColor[entry.result])}>{entry.result}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-medium text-foreground">{entry.stage}</span>
          {entry.retryCount != null && entry.retryCount > 0 ? <Badge variant="warning">retry {entry.retryCount}</Badge> : null}
        </div>
        {entry.action || entry.reason ? (
          <div className="truncate text-[11px] text-muted-foreground">{entry.action ?? entry.reason}</div>
        ) : null}
        {entry.role || entry.company ? (
          <div className="truncate text-[11px] text-muted-foreground">
            {entry.role} @ {entry.company}
          </div>
        ) : null}
      </div>
      {entry.durationMs != null ? (
        <span className="mono shrink-0 pt-0.5 text-[11px] text-muted-foreground">{formatDuration(entry.durationMs)}</span>
      ) : null}
    </div>
  );
}
