import { useEffect, useRef, useState } from 'react';

export interface PollOptions {
  intervalMs?: number;
  enabled?: boolean;
  onEvent?: () => void;
}

export function usePoll<T>(fetcher: () => Promise<T>, options: PollOptions = {}): { data: T | null; refresh: () => Promise<void> } {
  const { intervalMs = 1500, enabled = true, onEvent } = options;
  const [data, setData] = useState<T | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = async (): Promise<void> => {
    try {
      const next = await fetcherRef.current();
      setData(next);
    } catch {
      /* keep last known data */
    }
  };

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled, onEvent]);

  return { data, refresh };
}
