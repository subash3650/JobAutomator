import { useEffect, useRef, useState } from 'react';
import { getTracker } from '@/dashboard/src/services/tracker';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { ApplicationRecord } from '@/src/shared/types';

export function useTracker(intervalMs = 2500): { records: ApplicationRecord[]; refresh: () => Promise<void> } {
  const [records, setRecords] = useState<ApplicationRecord[]>([]);
  const fetchingRef = useRef(false);

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      setRecords(await getTracker());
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

  return { records, refresh };
}
