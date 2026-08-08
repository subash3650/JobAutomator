import type { StreamEvent, StreamEventKind } from '@/dashboard/src/types';
import type { AgentStateReply } from '@/src/messages/protocol';
import { AgentMsg, DashboardMsg } from '@/src/messages/protocol';

export interface BridgeStatus {
  connected: boolean;
  lastEventAt: number | null;
}

type Listener = (event: StreamEvent) => void;

const listeners = new Set<Listener>();
let port: ReturnType<typeof browser.runtime.connect> | null = null;
let portName: string | null = null;
let lastEventAt: number | null = null;

export function sendMessage<T>(message: unknown): Promise<T> {
  try {
    const result = browser.runtime.sendMessage(message) as Promise<T>;
    if (result && typeof result.then === 'function') return result;
    return Promise.resolve(result as T);
  } catch (error) {
    return Promise.reject(new Error(`Extension message failed: ${String(error)}`));
  }
}

function dispatch(event: StreamEvent): void {
  lastEventAt = Date.now();
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      /* listener errors are isolated */
    }
  }
}

export function connectDashboard(name = 'dashboard'): void {
  if (port && portName === name) return;
  portName = name;
  try {
    port = browser.runtime.connect({ name });
  } catch {
    port = null;
  }
  if (!port) return;
  port.onMessage.addListener((message: unknown) => {
    if (message && typeof message === 'object' && 'kind' in message) {
      dispatch(message as StreamEvent);
    }
  });
  port.onDisconnect.addListener(() => {
    port = null;
    if (browser.runtime.lastError) {
      /* extension context invalidated */
    }
  });
}

export function requestSnapshot(): void {
  if (port) {
    try {
      port.postMessage({ type: DashboardMsg.GetState });
    } catch {
      /* port closed */
    }
  }
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function streamStatus(): BridgeStatus {
  return { connected: !!port, lastEventAt };
}

export async function getAgentState(): Promise<AgentStateReply> {
  return sendMessage<AgentStateReply>({ type: AgentMsg.GetState });
}

export async function agentCommand(command: 'start' | 'pause' | 'resume' | 'stop'): Promise<{ ok: boolean; error?: string }> {
  const map = {
    start: AgentMsg.Start,
    pause: AgentMsg.Pause,
    resume: AgentMsg.Resume,
    stop: AgentMsg.Stop,
  } as const;
  return sendMessage<{ ok: boolean; error?: string }>({ type: map[command] });
}

export async function resumeWithAnswers(
  answers: Record<string, string>,
  remember: Record<string, boolean>,
): Promise<{ ok: boolean; error?: string }> {
  return sendMessage<{ ok: boolean; error?: string }>({
    type: AgentMsg.ResumeWithAnswers,
    answers,
    remember,
  });
}

export type StreamEventFn = (event: StreamEvent) => void;
export type StreamEventKindFn = (kind: StreamEventKind) => void;
