import type { ReactNode } from 'react';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';

export function EmptyState({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      {icon ? <div className="text-muted-foreground">{icon}</div> : null}
      <div className="text-sm font-medium text-foreground">{title}</div>
      {hint ? <div className="max-w-sm text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function JsonView({ value }: { value: unknown }) {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return (
    <ScrollArea className="h-full max-h-[420px] w-full rounded-md border bg-background/50 p-3">
      <pre className="mono text-[11px] leading-relaxed text-foreground">{text}</pre>
    </ScrollArea>
  );
}
