import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Zap } from 'lucide-react';
import { useEvents } from '@/dashboard/src/hooks/useEvents';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Button } from '@/dashboard/src/components/ui/button';
import { cn } from '@/dashboard/src/lib/utils';
import type { RuntimeEvent, RuntimeEventKind } from '@/src/messages/protocol';

type Group = 'agent' | 'job' | 'form' | 'ai' | 'capture' | 'other';

const KIND_GROUP: Record<RuntimeEventKind, Group> = {
  'agent-started': 'agent',
  'agent-paused': 'agent',
  'agent-resumed': 'agent',
  'agent-stopped': 'agent',
  'collect-started': 'agent',
  'collect-finished': 'agent',
  stage: 'other',
  'job-selected': 'job',
  'job-opened': 'job',
  'easy-apply-found': 'job',
  'easy-apply-opened': 'job',
  'modal-opened': 'job',
  'external-apply-opened': 'job',
  'website-loaded': 'job',
  'resume-uploaded': 'job',
  'fields-filled': 'job',
  'review-reached': 'job',
  'submit-clicked': 'job',
  'application-submitted': 'job',
  retry: 'job',
  recovery: 'job',
  skipped: 'job',
  failed: 'job',
  'field-filled': 'form',
  'question-filled': 'form',
  'dropdown-selected': 'form',
  'radio-selected': 'form',
  'checkbox-selected': 'form',
  'validation-error': 'form',
  'ai-decision': 'ai',
  'legacy-fallback': 'ai',
  'screenshot-taken': 'capture',
  'dom-snapshot': 'capture',
};

const GROUP_LABEL: Record<Group, string> = {
  agent: 'Agent',
  job: 'Jobs',
  form: 'Form',
  ai: 'AI',
  capture: 'Capture',
  other: 'Other',
};

const GROUP_DOT: Record<Group, string> = {
  agent: 'bg-info',
  job: 'bg-success',
  form: 'bg-primary',
  ai: 'bg-warning',
  capture: 'bg-muted-foreground',
  other: 'bg-muted-foreground',
};

const DESTRUCTIVE_KINDS = new Set<RuntimeEventKind>(['failed', 'validation-error']);

function groupOf(event: RuntimeEvent): Group {
  return KIND_GROUP[event.kind] ?? 'other';
}

export default function EventsPage() {
  const { events, clear } = useEvents();
  const [filter, setFilter] = useState<Group | 'all'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return events;
    return events.filter((event) => groupOf(event) === filter);
  }, [events, filter]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filtered, autoScroll]);

  const onScroll = (): void => {
    const el = scrollRef.current;
    if (!el) return;
    setAutoScroll(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Live Runtime Events"
        description={`${events.length} events buffered · ${filtered.length} shown`}
      >
        <Badge variant="success">live stream</Badge>
        <Button variant="ghost" size="sm" onClick={() => void clear()}>
          <Eraser /> Clear
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <FilterTabs value={filter} onChange={setFilter} />
        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          {(Object.keys(GROUP_LABEL) as Group[]).map((group) => (
            <div key={group} className="flex items-center gap-1">
              <span className={cn('h-1.5 w-1.5 rounded-full', GROUP_DOT[group])} /> {GROUP_LABEL[group].toLowerCase()}
            </div>
          ))}
        </div>
      </div>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto border-t"
      >
        {filtered.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted-foreground">
            <Zap className="h-8 w-8" />
            <span className="text-sm">No runtime events yet. Start the agent to see live activity.</span>
          </div>
        ) : (
          filtered.map((event) => <EventRow key={event.id} event={event} />)
        )}
      </div>
    </div>
  );
}

function EventRow({ event }: { event: RuntimeEvent }) {
  const group = groupOf(event);
  const destructive = DESTRUCTIVE_KINDS.has(event.kind);
  const badgeVariant: 'destructive' | 'warning' | 'success' | 'info' | 'outline' = destructive
    ? 'destructive'
    : group === 'ai'
      ? 'warning'
      : group === 'job'
        ? 'success'
        : group === 'agent'
          ? 'info'
          : 'outline';
  const jobContext = event.role && event.company ? `${event.role} @ ${event.company}` : event.company ?? event.role ?? null;
  const hasData = event.data && Object.keys(event.data).length > 0;
  return (
    <div className="border-b px-5 py-2 hover:bg-accent/40">
      <div className="flex items-start gap-2">
        <span className="mono shrink-0 pt-px text-[11px] text-muted-foreground">
          {new Date(event.ts).toLocaleTimeString([], { hour12: false })}
        </span>
        <Badge variant={badgeVariant} className="shrink-0 px-1.5 py-0 text-[10px]">
          {event.kind}
        </Badge>
        <span className="min-w-0 flex-1 text-[12px] leading-snug">
          <span className="font-medium text-foreground">{event.label}</span>
          {event.detail ? <span className="text-muted-foreground"> · {event.detail}</span> : null}
        </span>
        {jobContext ? <span className="shrink-0 truncate text-[11px] text-muted-foreground">{jobContext}</span> : null}
      </div>
      {hasData ? (
        <details className="mt-1 pl-[74px]">
          <summary className="cursor-pointer text-[10px] text-muted-foreground">details</summary>
          <pre className="mono mt-1 max-h-40 overflow-auto rounded bg-muted/40 p-2 text-[10px] text-muted-foreground">
            {JSON.stringify(event.data, null, 2)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

function FilterTabs({ value, onChange }: { value: Group | 'all'; onChange: (v: Group | 'all') => void }) {
  const options: { value: Group | 'all'; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'agent', label: 'Agent' },
    { value: 'job', label: 'Jobs' },
    { value: 'form', label: 'Form' },
    { value: 'ai', label: 'AI' },
    { value: 'capture', label: 'Capture' },
  ];
  return (
    <div className="flex items-center gap-1 rounded-md bg-secondary p-1">
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded px-2 py-0.5 text-[11px] transition-colors',
            value === option.value ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
