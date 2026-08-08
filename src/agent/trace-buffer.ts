import { KEYS } from '@/src/shared/keys';

export interface TraceCheckpoint {
  number: number;
  label: string;
  status: 'PASS' | 'FAIL';
  detail?: string;
  durationMs?: number;
}

export interface TraceEntry {
  ts: string;
  phase: 'ENTER' | 'EXIT' | 'WAIT' | 'SUCCESS' | 'FAILED' | 'CHECKPOINT' | 'MSG' | 'ABORT';
  fn: string;
  detail?: string;
  durationMs?: number;
}

export interface TraceResult {
  runId: string;
  startTime: string;
  endTime?: string;
  totalDurationMs?: number;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'ABORTED';
  checkpoints: TraceCheckpoint[];
  entries: TraceEntry[];
  summary: string;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export class TraceBuffer {
  private runId: string;
  private startTime: number;
  private checkpoints: TraceCheckpoint[] = [];
  private entries: TraceEntry[] = [];
  private checkpointCounter = 0;
  private status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'ABORTED' = 'RUNNING';
  private stageStart: number | null = null;

  constructor(runId: string) {
    this.runId = runId;
    this.startTime = Date.now();
    this.log('ENTER', 'AgentRuntime.start()');
  }

  enter(fn: string, detail?: string): void {
    this.stageStart = Date.now();
    this.log('ENTER', fn, detail);
  }

  exit(fn: string, detail?: string): void {
    const durationMs = this.stageStart != null ? Date.now() - this.stageStart : undefined;
    this.log('EXIT', fn, detail, durationMs);
    this.stageStart = null;
  }

  wait(fn: string, detail?: string): void {
    this.log('WAIT', fn, detail);
  }

  success(fn: string, detail?: string): void {
    const durationMs = this.stageStart != null ? Date.now() - this.stageStart : undefined;
    this.log('SUCCESS', fn, detail, durationMs);
    this.stageStart = null;
  }

  failed(fn: string, detail?: string): void {
    const durationMs = this.stageStart != null ? Date.now() - this.stageStart : undefined;
    this.log('FAILED', fn, detail, durationMs);
    this.stageStart = null;
  }

  checkpoint(label: string, status: 'PASS' | 'FAIL', detail?: string): void {
    this.checkpointCounter++;
    const checkpoint: TraceCheckpoint = {
      number: this.checkpointCounter,
      label,
      status,
      detail,
    };
    this.checkpoints.push(checkpoint);
    this.log('CHECKPOINT', `#${this.checkpointCounter} ${label}`, `${status}${detail ? `: ${detail}` : ''}`);

    if (status === 'FAIL' && this.status === 'RUNNING') {
      this.status = 'ABORTED';
      this.log('ABORT', 'Pipeline Aborted', `Failed at checkpoint #${this.checkpointCounter}: ${label}`);
    }
  }

  msg(from: string, to: string, type: string, detail?: string, durationMs?: number): void {
    this.log('MSG', `${from} → ${to} ${type}`, detail, durationMs);
  }

  abort(reason: string): void {
    this.status = 'ABORTED';
    this.log('ABORT', 'Pipeline Aborted', reason);
  }

  complete(): void {
    this.status = 'COMPLETED';
    this.log('EXIT', 'AgentRuntime.start()', 'completed');
  }

  fail(reason: string): void {
    this.status = 'FAILED';
    this.log('FAILED', 'AgentRuntime.start()', reason);
  }

  private log(phase: TraceEntry['phase'], fn: string, detail?: string, durationMs?: number): void {
    const entry: TraceEntry = {
      ts: new Date().toISOString(),
      phase,
      fn,
      detail,
      durationMs,
    };
    this.entries.push(entry);
    console.log(`[${this.runId}] ${phase} ${fn}${detail ? ` ${detail}` : ''}${durationMs != null ? ` (${formatDuration(durationMs)})` : ''}`);
  }

  getResult(): TraceResult {
    const endTime = Date.now();
    const totalDurationMs = endTime - this.startTime;
    const passed = this.checkpoints.filter((c) => c.status === 'PASS').length;
    const failed = this.checkpoints.filter((c) => c.status === 'FAIL').length;
    const summary = this.buildSummary(passed, failed, totalDurationMs);

    return {
      runId: this.runId,
      startTime: new Date(this.startTime).toISOString(),
      endTime: new Date(endTime).toISOString(),
      totalDurationMs,
      status: this.status,
      checkpoints: this.checkpoints,
      entries: this.entries,
      summary,
    };
  }

  private buildSummary(passed: number, failed: number, durationMs: number): string {
    const lines: string[] = [
      `RUN ${this.runId}`,
      '',
    ];
    for (const cp of this.checkpoints) {
      const icon = cp.status === 'PASS' ? '✓' : '✗';
      const detail = cp.detail ? ` (${cp.detail})` : '';
      lines.push(`${icon} ${cp.label}${detail}`);
    }
    lines.push('');
    lines.push(`Duration: ${formatDuration(durationMs)}`);
    lines.push(`Status: ${this.status}`);
    if (failed > 0) {
      const failCheckpoint = this.checkpoints.find((c) => c.status === 'FAIL');
      if (failCheckpoint) {
        lines.push(`Reason: ${failCheckpoint.detail ?? failCheckpoint.label}`);
      }
    }
    return lines.join('\n');
  }
}

let activeTrace: TraceBuffer | null = null;
let fallbackCounter = 0;

export function beginTrace(): TraceBuffer {
  const ts = new Date();
  const dateStr = `${ts.getFullYear()}${String(ts.getMonth() + 1).padStart(2, '0')}${String(ts.getDate()).padStart(2, '0')}`;
  let runNumber = 0;
  try {
    const raw = localStorage.getItem(KEYS.runs);
    const runs = JSON.parse(raw ?? '[]') as Array<{ id: string }>;
    const todayRuns = runs.filter((r) => r.id.startsWith(`${dateStr}-`));
    runNumber = todayRuns.length;
  } catch {
    // localStorage unavailable in service worker — use fallback counter
    fallbackCounter += 1;
    runNumber = fallbackCounter;
  }
  const runId = `${dateStr}-${String(runNumber + 1).padStart(3, '0')}`;
  activeTrace = new TraceBuffer(runId);
  return activeTrace;
}

export function getActiveTrace(): TraceBuffer | null {
  return activeTrace;
}

export async function persistTrace(result: TraceResult): Promise<void> {
  const key = `agent.trace.${result.runId}`;
  try {
    await browser.storage.local.set({ [key]: result });
  } catch {
    // storage may be full or unavailable
  }
}

export async function getTrace(runId: string): Promise<TraceResult | null> {
  const key = `agent.trace.${runId}`;
  try {
    const raw = await browser.storage.local.get(key);
    return (raw[key] as TraceResult) ?? null;
  } catch {
    return null;
  }
}
