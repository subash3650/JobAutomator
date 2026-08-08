import { useEffect, useRef, useState } from 'react';
import { getQueue } from '@/dashboard/src/services/queue';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { QueueItem } from '@/src/shared/types';

export function useQueue(intervalMs = 1500): { items: QueueItem[]; refresh: () => Promise<void> } {
  const [items, setItems] = useState<QueueItem[]>([]);
  const fetchingRef = useRef(false);

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      setItems(await getQueue());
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

  return { items, refresh };
}
