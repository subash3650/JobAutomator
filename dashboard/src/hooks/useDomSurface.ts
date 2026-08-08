import { useEffect, useRef, useState } from 'react';
import { getDomSurface } from '@/dashboard/src/services/dom';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { DomSurface } from '@/dashboard/src/types';

export function useDomSurface(intervalMs = 2500): { surface: DomSurface | null; refresh: () => Promise<void> } {
  const [surface, setSurface] = useState<DomSurface | null>(null);
  const fetchingRef = useRef(false);

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      setSurface(await getDomSurface());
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

  return { surface, refresh };
}
