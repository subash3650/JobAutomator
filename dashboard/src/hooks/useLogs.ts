import { useEffect, useRef, useState } from 'react';
import { clearLogs, getLogs } from '@/dashboard/src/services/logs';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { LogEntry } from '@/src/shared/types';

export function useLogs(intervalMs = 800): {
  entries: LogEntry[];
  refresh: () => Promise<void>;
  clear: () => Promise<void>;
} {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const fetchingRef = useRef(false);

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const next = await getLogs();
      setEntries((prev) => (prev.length === next.length && prev.length > 0 && prev[0] === next[0] ? prev : next));
    } finally {
      fetchingRef.current = false;
    }
  };

  useEffect(() => {
    connectDashboard();
    void refresh();
    const id = window.setInterval(() => void refresh(), intervalMs);
    const unsubscribe = subscribe(() => void refresh());
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);

  const clear = async (): Promise<void> => {
    await clearLogs();
    setEntries([]);
  };

  return { entries, refresh, clear };
}
