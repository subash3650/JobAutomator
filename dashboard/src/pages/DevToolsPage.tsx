import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Wrench } from 'lucide-react';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { useEvents } from '@/dashboard/src/hooks/useEvents';
import { useLogs } from '@/dashboard/src/hooks/useLogs';
import { useTimeline } from '@/dashboard/src/hooks/useTimeline';
import { useQueue } from '@/dashboard/src/hooks/useQueue';
import { loadFeatureFlags, saveFeatureFlags } from '@/dashboard/src/services/config';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Button } from '@/dashboard/src/components/ui/button';
import { Card } from '@/dashboard/src/components/ui/card';
import { Switch } from '@/dashboard/src/components/ui/switch';
import { EmptyState } from '@/dashboard/src/components/JsonView';
import type { FeatureFlags } from '@/src/core/config';

const PAGES: { route: string; name: string; purpose: string }[] = [
  { route: '/', name: 'Overview', purpose: 'Agent controls, run progress, current job' },
  { route: '/monitor', name: 'Runtime Monitor', purpose: 'Live queue + runtime telemetry, throughput, activity' },
  { route: '/logs', name: 'Live Logs', purpose: 'Buffered runtime/AI/autofill logs' },
  { route: '/events', name: 'Live Events', purpose: 'Live runtime event stream (stages, fields, decisions)' },
  { route: '/ai', name: 'AI Inspector', purpose: 'Intelligence decision cards parsed from [Intelligence] logs' },
  { route: '/dom', name: 'DOM Inspector', purpose: 'Live DOM surface, controls, dialogs, snapshots, selector diagnostic' },
  { route: '/queue', name: 'Queue', purpose: 'Job queue with status/attempts/errors' },
  { route: '/timeline', name: 'Timeline', purpose: 'Per-run stage pipeline and entries' },
  { route: '/replay', name: 'Replay', purpose: 'Step-through replay of a past application' },
  { route: '/runtime', name: 'Runtime State', purpose: 'Raw agent state snapshot' },
  { route: '/settings', name: 'Settings', purpose: 'Profile, templates, agent configuration' },
  { route: '/devtools', name: 'Developer Tools', purpose: 'This page — flags, version, exports, reference' },
];

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DevToolsPage() {
  const agent = useAgentState();
  const { events } = useEvents();
  const { entries: logs } = useLogs();
  const { entries: timeline, runs } = useTimeline();
  const { items } = useQueue();
  const [flags, setFlags] = useState<FeatureFlags | null>(null);
  const [manifest, setManifest] = useState<{ name?: string; version?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void loadFeatureFlags().then(setFlags);
    try {
      setManifest(browser.runtime.getManifest());
    } catch {
      setManifest(null);
    }
  }, []);

  const state = agent?.state;

  const timelineCsv = useMemo(() => {
    const header = 'ts,runId,stage,result,elapsedMs,action,reason,jobId,company,role';
    const rows = timeline.map((entry) =>
      [entry.ts, entry.runId, entry.stage, entry.result, entry.elapsedMs, entry.action ?? '', entry.reason ?? '', entry.jobId ?? '', entry.company ?? '', entry.role ?? '']
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(','),
    );
    return [header, ...rows].join('\n');
  }, [timeline]);

  const exportTimelineCsv = (): void => {
    download(`timeline-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`, timelineCsv, 'text/csv');
  };

  const copyTimelineJson = async (): Promise<void> => {
    await navigator.clipboard.writeText(JSON.stringify(timeline, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const exportLogsJson = (): void => {
    download(`logs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, JSON.stringify(logs, null, 2), 'application/json');
  };

  const toggleFlag = async (flag: keyof FeatureFlags, value: boolean): Promise<void> => {
    const next = { ...(flags ?? { useIntelligenceEngine: true }), [flag]: value } as FeatureFlags;
    const saved = await saveFeatureFlags(next);
    if (saved) setFlags(next);
  };

  return (
    <div>
      <PageHeader title="Developer Tools" description="Diagnostics, flags, exports and dashboard reference">
        <Badge variant={agent?.ok ? 'success' : 'destructive'}>{agent?.ok ? 'extension reachable' : 'extension unreachable'}</Badge>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 px-5">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Wrench className="mr-1 inline h-3.5 w-3.5" /> Diagnostics
            </Card.Title>
            <Badge variant="info">live</Badge>
          </Card.Header>
          <Card.Content className="space-y-2">
            <Row label="Extension" value={<span className="mono text-xs">{manifest?.name ?? '—'} v{manifest?.version ?? '?'}</span>} />
            <Row label="Session" value={<span className="mono text-xs">{state?.sessionId ?? '—'}</span>} />
            <Row label="Config hash" value={<span className="mono text-xs text-success">{state?.configHash ?? '—'}</span>} />
            <Row label="Phase" value={<Badge variant={state?.active ? 'success' : 'secondary'}>{state?.phase ?? 'idle'}</Badge>} />
            <Row label="Buffers" value={<span className="tabular-nums text-xs">{events.length} events · {logs.length} logs · {timeline.length} timeline · {runs.length} runs · {items.length} queue</span>} />
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Feature flags</Card.Title>
            <Card.Description>In-memory flags on the background runtime (not persisted)</Card.Description>
          </Card.Header>
          <Card.Content className="space-y-2">
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <div>
                <div className="text-xs text-foreground">useIntelligenceEngine</div>
                <div className="text-[11px] text-muted-foreground">Route autofill decisions through the Intelligence Engine</div>
              </div>
              <Switch
                checked={flags?.useIntelligenceEngine ?? true}
                onCheckedChange={(value) => void toggleFlag('useIntelligenceEngine', value)}
              />
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <Download className="mr-1 inline h-3.5 w-3.5" /> Exports
            </Card.Title>
            <Badge variant="secondary">dev artifacts</Badge>
          </Card.Header>
          <Card.Content>
            {timeline.length === 0 && logs.length === 0 ? (
              <EmptyState title="Nothing to export yet" hint="Run the agent to produce timeline and log data." />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={exportTimelineCsv} disabled={timeline.length === 0}>
                  <Download /> Timeline CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => void copyTimelineJson()} disabled={timeline.length === 0}>
                  {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Timeline JSON'}
                </Button>
                <Button variant="outline" size="sm" onClick={exportLogsJson} disabled={logs.length === 0}>
                  <Download /> Logs JSON
                </Button>
              </div>
            )}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">
              <FileCode2 className="mr-1 inline h-3.5 w-3.5" /> Dashboard reference
            </Card.Title>
            <Badge variant="secondary">no Chrome DevTools needed</Badge>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {PAGES.map((page) => (
                <div key={page.route} className="flex items-start gap-1.5 text-[11px]">
                  <span className="mono shrink-0 text-muted-foreground">{page.route}</span>
                  <span className="min-w-0 text-muted-foreground">
                    <span className="text-foreground">{page.name}</span> — {page.purpose}
                  </span>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      </div>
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
