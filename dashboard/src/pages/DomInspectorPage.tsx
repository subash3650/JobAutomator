import { useState } from 'react';
import { RefreshCw, ScanSearch, Wrench } from 'lucide-react';
import { useDomSurface } from '@/dashboard/src/hooks/useDomSurface';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { getDomDiagnostic } from '@/dashboard/src/services/dom';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { PhaseBadge } from '@/dashboard/src/components/LevelBadge';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Card } from '@/dashboard/src/components/ui/card';
import { Button } from '@/dashboard/src/components/ui/button';
import { EmptyState, JsonView } from '@/dashboard/src/components/JsonView';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { formatTime } from '@/dashboard/src/lib/utils';
import type { ApplyCandidate } from '@/src/shared/types';
import type { DomDiagnosticResult } from '@/dashboard/src/services/dom';

export default function DomInspectorPage() {
  const { surface, refresh } = useDomSurface();
  const agent = useAgentState();
  const [diagnostic, setDiagnostic] = useState<DomDiagnosticResult | null>(null);
  const [running, setRunning] = useState(false);

  const runDiagnostic = async (): Promise<void> => {
    setRunning(true);
    try {
      setDiagnostic(await getDomDiagnostic(agent?.state?.currentUrl));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Current DOM Inspector"
        description={surface?.url ?? 'Live view of the agent tab'}
      >
        <Badge variant="info">snapshot {surface?.hash ?? '—'}</Badge>
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCw /> Refresh
        </Button>
      </PageHeader>

      <div className="grid grid-cols-4 gap-3 px-5">
        <Card className="col-span-2">
          <Card.Header>
            <Card.Title className="text-sm">Page</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-2">
            <Row label="URL" value={<span className="mono text-xs">{surface?.url ?? '—'}</span>} />
            <Row label="Title" value={<span className="text-xs">{surface?.title ?? '—'}</span>} />
            <Row label="Platform" value={surface?.platform ?? '—'} />
            <Row label="Phase" value={<PhaseBadge phase={agent?.state?.phase ?? 'idle'} />} />
            <Row label="State" value={<Badge variant="secondary">{surface?.state ?? 'unknown'}</Badge>} />
            <Row
              label="Modal"
              value={
                surface ? (
                  surface.modalOpen ? (
                    <Badge variant="success">open · {surface.dialogs.length} dialog{surface.dialogs.length === 1 ? '' : 's'}</Badge>
                  ) : (
                    <Badge variant="outline">closed</Badge>
                  )
                ) : (
                  '—'
                )
              }
            />
          </Card.Content>
        </Card>
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Surface</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-2">
            <Row label="Buttons" value={<Count n={surface?.buttons.length ?? 0} />} />
            <Row label="Inputs" value={<Count n={surface?.inputs.length ?? 0} />} />
            <Row label="Forms" value={<Count n={surface?.forms.length ?? 0} />} />
            {surface && surface.controls.length > 0 && (
              <div className="border-t pt-2">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Controls</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {surface.controls.map((c) => (
                    <span key={c.type} className="rounded border bg-background/50 px-1.5 py-0.5 text-[11px]">
                      <span className="mono text-foreground">{c.type}</span>
                      <span className="ml-1 tabular-nums text-muted-foreground">{c.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <Row label="Captured" value={<span className="mono text-xs">{surface ? formatTime(surface.snapshotAt) : '—'}</span>} />
          </Card.Content>
        </Card>
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Signature</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="mono rounded-md border bg-background/50 p-2 text-[11px] leading-relaxed text-muted-foreground">
              {surface?.signature ? (
                <ScrollArea className="h-32 w-full">{surface.signature}</ScrollArea>
              ) : (
                'No signature — no agent tab or content script not ready.'
              )}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>DOM hash</span>
              <span className="mono text-success">{surface?.hash ?? '—'}</span>
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">Buttons</Card.Title>
            <Badge variant="secondary">{surface?.buttons.length ?? 0}</Badge>
          </Card.Header>
          <Card.Content>
            {surface && surface.buttons.length > 0 ? (
              <ScrollArea className="h-56 w-full rounded-md border">
                <div className="flex flex-col">
                  {surface.buttons.map((button, index) => (
                    <ButtonRow key={`${button.text}-${index}`} button={button} index={index} />
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <EmptyState icon={<ScanSearch className="h-8 w-8" />} title="No buttons detected" hint="Navigate the agent tab to a job page to inspect its apply buttons." />
            )}
          </Card.Content>
        </Card>
        <Card>
          <Card.Header>
            <Card.Title className="text-sm">Raw surface</Card.Title>
          </Card.Header>
          <Card.Content>
            {surface ? (
              <JsonView
                value={{
                  buttons: surface.buttons,
                  inputs: surface.inputs,
                  forms: surface.forms,
                  controls: surface.controls,
                  dialogs: surface.dialogs,
                  formDetails: surface.formDetails,
                  modalOpen: surface.modalOpen,
                  signature: surface.signature,
                  hash: surface.hash,
                }}
              />
            ) : (
              <EmptyState icon={<ScanSearch className="h-8 w-8" />} title="No surface data" />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">Dialogs</Card.Title>
            <Badge variant="secondary">{surface?.dialogs.length ?? 0}</Badge>
          </Card.Header>
          <Card.Content>
            {surface && surface.dialogs.length > 0 ? (
              <div className="flex flex-col">
                {surface.dialogs.map((dialog, index) => (
                  <div key={index} className="flex items-start gap-2 border-b px-1 py-1.5 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <div className="mono truncate text-xs text-foreground">[role={dialog.role}]</div>
                      {dialog.label && <div className="truncate text-[11px] text-muted-foreground">{dialog.label}</div>}
                    </div>
                    {dialog.ariaModal ? <Badge variant="info">aria-modal</Badge> : null}
                    {dialog.visible ? <Badge variant="success">visible</Badge> : <Badge variant="warning">hidden</Badge>}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={<ScanSearch className="h-8 w-8" />} title="No dialogs" hint="No [role=dialog] / aria-modal elements on the page." />
            )}
          </Card.Content>
        </Card>
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">Forms</Card.Title>
            <Badge variant="secondary">{surface?.formDetails.length ?? 0}</Badge>
          </Card.Header>
          <Card.Content>
            {surface && surface.formDetails.length > 0 ? (
              <div className="flex flex-col">
                {surface.formDetails.map((form, index) => (
                  <div key={`${form.id}-${index}`} className="border-b py-1.5 last:border-b-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono truncate text-xs text-foreground">{form.id}</span>
                      <span className="tabular-nums text-[11px] text-muted-foreground">{form.controls} controls</span>
                    </div>
                    {form.action && <div className="mono truncate text-[11px] text-muted-foreground">{form.method} · {form.action}</div>}
                    {form.types.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {form.types.map((t) => (
                          <span key={t.type} className="rounded border bg-background/50 px-1.5 py-0.5 text-[11px]">
                            <span className="mono text-foreground">{t.type}</span>
                            <span className="ml-1 tabular-nums text-muted-foreground">{t.count}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={<ScanSearch className="h-8 w-8" />} title="No forms" />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">DOM snapshot</Card.Title>
            {surface?.domSnapshot ? (
              <Badge variant="secondary">{(surface.domSnapshot.length / 1024).toFixed(1)} KB</Badge>
            ) : null}
          </Card.Header>
          <Card.Content>
            {surface?.domSnapshot ? (
              <div className="mono rounded-md border bg-background/50 p-2 text-[11px] leading-relaxed text-muted-foreground">
                <ScrollArea className="h-56 w-full">{surface.domSnapshot}</ScrollArea>
              </div>
            ) : (
              <EmptyState icon={<ScanSearch className="h-8 w-8" />} title="No snapshot" hint="Unavailable — no agent tab or content script not ready." />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="px-5 pt-3">
        <Card>
          <Card.Header className="flex-row items-center justify-between">
            <Card.Title className="text-sm">DOM Diagnostic</Card.Title>
            <Button variant="outline" size="sm" disabled={running} onClick={() => void runDiagnostic()}>
              <Wrench /> {running ? 'Running…' : 'Run diagnostic'}
            </Button>
          </Card.Header>
          <Card.Content>
            {diagnostic ? (
              <div className="grid grid-cols-2 gap-3">
                {diagnostic.ok ? (
                  <>
                    <SelectorCounts title="Card selectors" data={diagnostic.cardSelectors} />
                    <SelectorCounts title="Title selectors" data={diagnostic.titleSelectors} />
                    <SelectorCounts title="Company selectors" data={diagnostic.companySelectors} />
                    <SelectorCounts title="Location selectors" data={diagnostic.locationSelectors} />
                    <SelectorCounts title="Apply method selectors" data={diagnostic.easyApplyBadgeSelectors} />
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Total cards found</div>
                      <div className="mt-1 text-sm text-foreground">{diagnostic.totalCardsFound ?? '—'}</div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-destructive">{diagnostic.error ?? 'Diagnostic failed'}</div>
                )}
              </div>
            ) : (
              <EmptyState title="Run a diagnostic" hint="Sends AgentMsg.DomDiagnostic to the content script to measure selector coverage on the current search page." />
            )}
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}

function ButtonRow({ button, index }: { button: ApplyCandidate; index: number }) {
  return (
    <div className="flex items-start gap-2 border-b px-3 py-1.5">
      <span className="mono shrink-0 text-[11px] text-muted-foreground">{index}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs text-foreground">{button.text ?? button.ariaLabel ?? '<no text>'}</div>
        <div className="mono truncate text-[11px] text-muted-foreground">
          {button.tag ?? 'unknown'} · {button.className ? `class="${button.className.slice(0, 40)}"` : button.ariaLabel ?? button.title ?? 'no id'}
        </div>
      </div>
      {button.visible ? <Badge variant="success">visible</Badge> : <Badge variant="warning">hidden</Badge>}
    </div>
  );
}

function SelectorCounts({ title, data }: { title: string; data?: Record<string, number> }) {
  const pairs = data ? Object.entries(data).sort((a, b) => b[1] - a[1]) : [];
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{title}</div>
      {pairs.length === 0 ? (
        <div className="mt-1 text-xs text-muted-foreground">none</div>
      ) : (
        <div className="mt-1 space-y-0.5">
          {pairs.slice(0, 6).map(([selector, count]) => (
            <div key={selector} className="flex items-center justify-between gap-2 text-xs">
              <span className="mono truncate text-foreground">{selector}</span>
              <span className="tabular-nums text-muted-foreground">{count}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tabular-nums text-sm text-foreground">{n}</span>;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate">{value}</span>
    </div>
  );
}
