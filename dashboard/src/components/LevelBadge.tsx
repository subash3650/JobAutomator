import type { AgentPhase, LogLevel } from '@/src/shared/types';
import { Badge } from '@/dashboard/src/components/ui/badge';

const PHASE_STYLE: Record<AgentPhase, 'success' | 'warning' | 'info' | 'ai' | 'destructive' | 'default' | 'secondary'> = {
  idle: 'secondary',
  starting: 'info',
  searching: 'info',
  collecting: 'info',
  deciding: 'ai',
  navigating: 'info',
  applying: 'ai',
  reviewing: 'warning',
  submitted: 'success',
  done: 'success',
  error: 'destructive',
  paused: 'warning',
};

export function PhaseBadge({ phase }: { phase: AgentPhase }) {
  return <Badge variant={PHASE_STYLE[phase] ?? 'secondary'}>{phase}</Badge>;
}

const LEVEL_STYLE: Record<LogLevel, 'success' | 'warning' | 'info' | 'ai' | 'destructive' | 'secondary'> = {
  debug: 'secondary',
  info: 'info',
  warn: 'warning',
  error: 'destructive',
};

export function LevelBadge({ level }: { level: LogLevel }) {
  return <Badge variant={LEVEL_STYLE[level] ?? 'secondary'}>{level}</Badge>;
}
