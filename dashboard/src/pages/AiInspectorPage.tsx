import { useMemo, useState } from 'react';
import { BrainCircuit, CheckCircle2, XCircle } from 'lucide-react';
import { useLogs } from '@/dashboard/src/hooks/useLogs';
import { getIntelligenceRecords } from '@/dashboard/src/services/ai';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { StatCard } from '@/dashboard/src/components/StatCard';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Card } from '@/dashboard/src/components/ui/card';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { EmptyState, JsonView } from '@/dashboard/src/components/JsonView';
import { cn } from '@/dashboard/src/lib/utils';
import { formatDateTime, formatDuration } from '@/dashboard/src/lib/utils';
import type { AiDecisionRecord } from '@/dashboard/src/types';

export default function AiInspectorPage() {
  const { entries } = useLogs();
  const records = useMemo(() => getIntelligenceRecords(entries), [entries]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = records.find((r) => r.ts === selectedId) ?? records[0];

  const stats = useMemo(() => {
    if (records.length === 0) return null;
    const used = records.filter((r) => r.decision === 'use-intelligence').length;
    const confidences = records
      .filter((r) => r.topConfidence != null)
      .map((r) => r.topConfidence as number);
    const avg = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : null;
    return { total: records.length, used, fallback: records.length - used, avg };
  }, [records]);

  return (
    <div>
      <PageHeader title="AI Inspector" description="Intelligence engine decisions captured from the running extension">
        <Badge variant="ai">intelligence</Badge>
      </PageHeader>

      <div className="grid grid-cols-4 gap-3 px-5">
        <StatCard label="Decisions" value={stats?.total ?? 0} accent="ai" />
        <StatCard label="Use Intelligence" value={stats?.used ?? 0} accent="success" />
        <StatCard label="Fallback" value={stats?.fallback ?? 0} accent="warning" />
        <StatCard label="Avg Confidence" value={stats?.avg != null ? stats.avg.toFixed(2) : '—'} accent="info" />
      </div>

      {records.length === 0 ? (
        <div className="px-5 pt-4">
          <Card>
            <EmptyState
              icon={<BrainCircuit className="h-10 w-10" />}
              title="No intelligence decisions captured"
              hint="Run the agent on a supported job board and the [Intelligence] decision blocks from the engine will appear here."
            />
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 px-5 pt-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <Card className="overflow-hidden">
            <div className="border-b px-4 py-2 text-xs font-medium text-muted-foreground">Decision history</div>
            <ScrollArea className="h-[480px]">
              <div className="flex flex-col">
                {records.map((record) => (
                  <button
                    key={record.ts}
                    onClick={() => setSelectedId(record.ts)}
                    className={cn(
                      'flex items-center justify-between gap-2 border-b px-4 py-2 text-left transition-colors hover:bg-accent/50',
                      selected?.ts === record.ts && 'bg-accent',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="mono truncate text-xs font-medium text-foreground">{record.intent}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDateTime(record.ts)} · {record.candidates} candidates
                      </div>
                    </div>
                    {record.decision === 'use-intelligence' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-warning" />
                    )}
                  </button>
                ))}
              </div>
            </ScrollArea>
          </Card>

          {selected ? <DetailPanel record={selected} /> : null}
        </div>
      )}
    </div>
  );
}

function DetailPanel({ record }: { record: AiDecisionRecord }) {
  const used = record.decision === 'use-intelligence';
  return (
    <div className="space-y-3">
      <Card>
        <Card.Header className="flex-row items-center justify-between">
          <div>
            <Card.Title className="mono text-sm">{record.intent}</Card.Title>
            <Card.Description>{formatDateTime(record.ts)}</Card.Description>
          </div>
          <Badge variant={used ? 'success' : 'warning'}>
            {used ? 'Decision: Use Intelligence' : 'Fallback → Legacy selector'}
          </Badge>
        </Card.Header>
        <Card.Content className="grid grid-cols-2 gap-3">
          <Field label="Intent" value={record.intent} mono />
          <Field label="Goal" value={record.goal ?? '—'} />
          <Field label="Page state" value={record.state ?? '—'} mono />
          <Field label="Candidates" value={String(record.candidates)} />
          <Field label="Confidence" value={record.topConfidence != null ? record.topConfidence.toFixed(2) : '—'} />
          <Field label="Execution" value={record.executionTimeMs != null ? `${formatDuration(record.executionTimeMs)} (${record.executionTimeMs}ms)` : '—'} />
          <Field label="Knowledge loaded" value={record.knowledgeLoaded ? 'yes' : 'no'} />
          <Field label="Reason" value={record.reason ?? record.fallbackReason ?? '—'} />
        </Card.Content>
      </Card>

      {record.knowledge.length > 0 ? (
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Knowledge Matched</Card.Title>
            <Card.Description>Knowledge sources the engine consulted for this intent</Card.Description>
          </Card.Header>
          <Card.Content className="flex flex-wrap gap-1.5">
            {record.knowledge.map((item) => (
              <span key={item} className="mono rounded border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground">
                {item}
              </span>
            ))}
          </Card.Content>
        </Card>
      ) : null}

      {record.domSignature ? (
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">DOM Signature</Card.Title>
            <Card.Description>Resolved element signature (tag, id, classes)</Card.Description>
          </Card.Header>
          <Card.Content>
            <code className="mono rounded-md border bg-background/50 px-3 py-2 text-xs text-success">{record.domSignature}</code>
          </Card.Content>
        </Card>
      ) : null}

      {record.topText ? (
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Top Candidate</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="mono rounded-md border bg-background/50 p-3 text-xs">{record.topText}</div>
            {record.reason ? (
              <div className="mt-2 text-xs text-muted-foreground">
                <span className="text-foreground">Reasoning:</span> {record.reason}
              </div>
            ) : null}
          </Card.Content>
        </Card>
      ) : null}

      {record.fallbackReason ? (
        <Card>
          <Card.Header>
            <Card.Title className="text-sm text-warning">Fallback</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="text-xs text-muted-foreground">{record.fallbackReason}</div>
          </Card.Content>
        </Card>
      ) : null}

      <Card>
        <Card.Header>
          <Card.Title className="text-sm">Raw decision block</Card.Title>
        </Card.Header>
        <Card.Content>
          <JsonView value={record.raw.join('\n')} />
        </Card.Content>
      </Card>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn('mt-0.5 truncate text-sm text-foreground', mono && 'mono')}>{value}</div>
    </div>
  );
}
