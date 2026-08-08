import { useEffect, useRef, useState } from 'react';
import { getAgentState } from '@/dashboard/src/services/agent';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { AgentStateReply } from '@/src/messages/protocol';

export function useAgentState(intervalMs = 1200): AgentStateReply | null {
  const [agent, setAgent] = useState<AgentStateReply | null>(null);
  const fetchRef = useRef<() => void>(() => {});
  fetchRef.current = () => {
    void getAgentState()
      .then(setAgent)
      .catch(() => {
        /* keep last known */
      });
  };

  useEffect(() => {
    connectDashboard();
    void fetchRef.current();
    const id = window.setInterval(() => void fetchRef.current(), intervalMs);
    const unsubscribe = subscribe(() => void fetchRef.current());
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);

  return agent;
}
