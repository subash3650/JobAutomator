import { useEffect, useRef, useState } from 'react';
import { getRuns, getTimeline } from '@/dashboard/src/services/timeline';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { RunSession, TimelineEntry } from '@/src/shared/types';

export function useTimeline(intervalMs = 2500): {
  entries: TimelineEntry[];
  runs: RunSession[];
  refresh: () => Promise<void>;
} {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [runs, setRuns] = useState<RunSession[]>([]);
  const fetchingRef = useRef(false);

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const [nextEntries, nextRuns] = await Promise.all([getTimeline(), getRuns()]);
      setEntries(nextEntries);
      setRuns(nextRuns);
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

  return { entries, runs, refresh };
}
