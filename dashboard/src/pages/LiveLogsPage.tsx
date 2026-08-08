import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Eraser, Search, Terminal } from 'lucide-react';
import { useLogs } from '@/dashboard/src/hooks/useLogs';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { LevelBadge } from '@/dashboard/src/components/LevelBadge';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Button } from '@/dashboard/src/components/ui/button';
import { Input } from '@/dashboard/src/components/ui/input';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { cn } from '@/dashboard/src/lib/utils';
import type { LogEntry, LogLevel } from '@/src/shared/types';

type Category = 'all' | 'ai' | 'runtime' | 'autofill' | 'recovery';
type LevelFilter = 'all' | LogLevel;

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function categoryOf(entry: LogEntry): Category {
  const source = entry.source.toLowerCase();
  const message = entry.message.toLowerCase();
  if (message.includes('[intelligence]') || source === 'intelligence') return 'ai';
  if (message.includes('recovery') || source.includes('recovery')) return 'recovery';
  if (message.includes('autofill') || source.includes('autofill') || source === 'fill') return 'autofill';
  return 'runtime';
}

function isLevelMatch(entry: LogEntry, filter: LevelFilter): boolean {
  if (filter === 'all') return true;
  return LEVEL_ORDER[entry.level] >= LEVEL_ORDER[filter];
}

export default function LiveLogsPage() {
  const { entries, clear } = useLogs();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries
      .filter((entry) => {
        if (category !== 'all' && categoryOf(entry) !== category) return false;
        if (!isLevelMatch(entry, level)) return false;
        if (query && !entry.message.toLowerCase().includes(query) && !entry.source.toLowerCase().includes(query)) return false;
        return true;
      })
      .slice(-500);
  }, [entries, search, category, level]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filtered, autoScroll]);

  const copyAll = async (): Promise<void> => {
    const text = filtered
      .map((e) => `[${new Date(e.ts).toISOString()}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`)
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const exportAll = (): void => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onScroll = (): void => {
    const el = scrollRef.current;
    if (!el) return;
    setAutoScroll(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Live Logs"
        description={`${entries.length} buffered entries · ${filtered.length} shown`}
      >
        <Badge variant="success">live</Badge>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <div className="relative w-72">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search message or source…"
            className="pl-8"
          />
        </div>
        <CategoryTabs value={category} onChange={setCategory} />
        <LevelTabs value={level} onChange={setLevel} />
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void copyAll()}>
            <Copy /> {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="outline" size="sm" onClick={exportAll}>
            <Download /> Export
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void clear()}>
            <Eraser /> Clear
          </Button>
        </div>
      </div>

      <div className="mx-5 mb-3 grid grid-cols-4 gap-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-info" /> runtime</div>
        <div className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-ai" /> ai</div>
        <div className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-success" /> autofill</div>
        <div className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-warning" /> recovery</div>
      </div>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto border-t"
      >
        <div ref={listRef} className="min-w-full">
          {filtered.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted-foreground">
              <Terminal className="h-8 w-8" />
              <span className="text-sm">No log entries match the current filters.</span>
            </div>
          ) : (
            filtered.map((entry, index) => (
              <LogRow key={`${entry.ts}-${entry.source}-${entry.message.length}-${index}`} entry={entry} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function LogRow({ entry }: { entry: LogEntry }) {
  const category = categoryOf(entry);
  const multiline = entry.message.includes('\n');
  return (
    <div className="flex items-start gap-2 border-b px-5 py-1.5 hover:bg-accent/40">
      <span className="mono shrink-0 pt-px text-[11px] text-muted-foreground">
        {new Date(entry.ts).toLocaleTimeString([], { hour12: false })}
      </span>
      <LevelBadge level={entry.level} />
      <span
        className={cn(
          'mono shrink-0 pt-px text-[11px]',
          category === 'ai' ? 'text-ai' : category === 'autofill' ? 'text-success' : category === 'recovery' ? 'text-warning' : 'text-muted-foreground',
        )}
      >
        {entry.source}
      </span>
      <span className="mono min-w-0 flex-1 whitespace-pre-wrap break-all text-[12px] leading-snug text-foreground">
        {entry.message}
      </span>
      {multiline ? <Badge variant="outline" className="shrink-0">block</Badge> : null}
    </div>
  );
}

function CategoryTabs({ value, onChange }: { value: Category; onChange: (v: Category) => void }) {
  const options: { value: Category; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'runtime', label: 'Runtime' },
    { value: 'ai', label: 'AI' },
    { value: 'autofill', label: 'Autofill' },
    { value: 'recovery', label: 'Recovery' },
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

function LevelTabs({ value, onChange }: { value: LevelFilter; onChange: (v: LevelFilter) => void }) {
  const options: LevelFilter[] = ['all', 'debug', 'info', 'warn', 'error'];
  return (
    <div className="flex items-center gap-1 rounded-md bg-secondary p-1">
      {options.map((option) => (
        <button
          key={option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded px-2 py-0.5 text-[11px] uppercase transition-colors',
            value === option ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
