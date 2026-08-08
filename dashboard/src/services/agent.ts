import type { AgentStateReply } from '@/src/messages/protocol';
import { agentCommand, getAgentState } from '@/dashboard/src/bridge/messaging';

export interface AgentCommandReply {
  ok: boolean;
  error?: string;
}

export { getAgentState };
export type { AgentStateReply };

export function sendCommand(command: 'start' | 'pause' | 'resume' | 'stop'): Promise<AgentCommandReply> {
  return agentCommand(command);
}
