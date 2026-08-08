import { useMemo, useState } from 'react';
import { ListOrdered } from 'lucide-react';
import { useQueue } from '@/dashboard/src/hooks/useQueue';
import { useAgentState } from '@/dashboard/src/hooks/useAgentState';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { StatCard } from '@/dashboard/src/components/StatCard';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Card } from '@/dashboard/src/components/ui/card';
import { Button } from '@/dashboard/src/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/dashboard/src/components/ui/table';
import { EmptyState } from '@/dashboard/src/components/JsonView';
import { cn, formatDateTime } from '@/dashboard/src/lib/utils';
import type { QueueItem, QueueItemStatus } from '@/src/shared/types';

const STATUS_VARIANT: Record<QueueItemStatus, 'secondary' | 'info' | 'success' | 'warning' | 'destructive' | 'ai'> = {
  pending: 'secondary',
  running: 'ai',
  paused_manual: 'warning',
  completed: 'success',
  skipped: 'warning',
  failed: 'destructive',
  retry: 'info',
};

const STATUS_ORDER: QueueItemStatus[] = ['running', 'paused_manual', 'pending', 'retry', 'completed', 'skipped', 'failed'];

export default function QueuePage() {
  const { items } = useQueue();
  const agent = useAgentState();
  const [statusFilter, setStatusFilter] = useState<QueueItemStatus | 'all'>('all');

  const counts = useMemo(() => {
    const stats: Record<string, number> = { total: items.length };
    for (const item of items) stats[item.status] = (stats[item.status] ?? 0) + 1;
    return stats;
  }, [items]);

  const filtered = useMemo(
    () => (statusFilter === 'all' ? items : items.filter((item) => item.status === statusFilter)),
    [items, statusFilter],
  );

  return (
    <div>
      <PageHeader title="Queue" description={`${items.length} items · ${agent?.queue?.running ?? 0} running now`} />

      <div className="grid grid-cols-6 gap-3 px-5">
        <StatCard label="Total" value={counts.total ?? 0} accent="info" />
        <StatCard label="Pending" value={counts.pending ?? 0} />
        <StatCard label="Running" value={counts.running ?? 0} accent="ai" />
        <StatCard label="Completed" value={counts.completed ?? 0} accent="success" />
        <StatCard label="Skipped" value={counts.skipped ?? 0} accent="warning" />
        <StatCard label="Failed / Retry" value={`${counts.failed ?? 0} / ${counts.retry ?? 0}`} accent="destructive" />
      </div>

      <div className="px-5 pt-3">
        <div className="mb-3 flex flex-wrap items-center gap-1">
          <FilterChip label="All" count={counts.total ?? 0} active={statusFilter === 'all'} onClick={() => setStatusFilter('all')} />
          {STATUS_ORDER.map((status) => (
            <FilterChip
              key={status}
              label={status}
              count={counts[status] ?? 0}
              active={statusFilter === status}
              onClick={() => setStatusFilter(status)}
            />
          ))}
        </div>

        <Card className="overflow-hidden">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ListOrdered className="h-10 w-10" />}
              title="Queue is empty"
              hint="Collected jobs appear here as the agent runs. Start the agent from the Overview to build the queue."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Status</TableHead>
                  <TableHead>Job</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[item.status]}>{item.status}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">{item.title}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {item.company} · {item.location || '—'}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.applyType === 'easy-apply' || item.easyApply ? 'ai' : 'secondary'}>
                        {item.applyType ?? (item.easyApply ? 'easy-apply' : 'external')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className="tabular-nums text-xs text-muted-foreground">
                        {item.attempt}/{item.maxAttempts}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="mono text-[11px] text-muted-foreground">{formatDateTime(item.addedAt)}</span>
                    </TableCell>
                    <TableCell>
                      {item.error ? (
                        <span className="block max-w-[220px] truncate text-[11px] text-destructive" title={item.error}>
                          {item.error}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}

function FilterChip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <Button
      variant={active ? 'default' : 'ghost'}
      size="sm"
      onClick={onClick}
      className={cn('h-7 text-xs', !active && 'text-muted-foreground')}
    >
      {label}
      <span className={cn('tabular-nums', active ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{count}</span>
    </Button>
  );
}
