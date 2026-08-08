import type { ReactNode } from 'react';
import { Card } from '@/dashboard/src/components/ui/card';
import { cn } from '@/dashboard/src/lib/utils';

export function StatCard({
  label,
  value,
  sub,
  accent,
  children,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: 'success' | 'warning' | 'destructive' | 'info' | 'ai';
  children?: ReactNode;
}) {
  return (
    <Card className="relative overflow-hidden">
      <Card.Header className="pb-1">
        <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      </Card.Header>
      <Card.Content className="pt-0">
        <div
          className={cn(
            'text-2xl font-semibold tabular-nums',
            accent === 'success' && 'text-success',
            accent === 'warning' && 'text-warning',
            accent === 'destructive' && 'text-destructive',
            accent === 'info' && 'text-info',
            accent === 'ai' && 'text-ai',
          )}
        >
          {value}
        </div>
        {sub ? <div className="mt-1 text-xs text-muted-foreground">{sub}</div> : null}
        {children}
      </Card.Content>
    </Card>
  );
}
