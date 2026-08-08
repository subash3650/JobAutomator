import { useEffect, useRef, useState } from 'react';
import { clearEvents, getEvents } from '@/dashboard/src/services/events';
import { connectDashboard, subscribe } from '@/dashboard/src/bridge/messaging';
import type { RuntimeEvent } from '@/src/messages/protocol';

const MAX_EVENTS = 500;

export function useEvents(intervalMs = 700): {
  events: RuntimeEvent[];
  refresh: () => Promise<void>;
  clear: () => Promise<void>;
} {
  const [events, setEvents] = useState<RuntimeEvent[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const fetchingRef = useRef(false);

  const merge = (next: RuntimeEvent[]): void => {
    setEvents((prev) => {
      const merged = [...next];
      for (const event of prev) {
        if (!seenRef.current.has(event.id) && !merged.some((e) => e.id === event.id)) {
          merged.push(event);
        }
      }
      merged.sort((a, b) => b.ts - a.ts);
      for (const event of merged) seenRef.current.add(event.id);
      return merged.slice(0, MAX_EVENTS);
    });
  };

  const refresh = async (): Promise<void> => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const next = await getEvents();
      if (next.length > 0) merge(next);
    } finally {
      fetchingRef.current = false;
    }
  };

  useEffect(() => {
    connectDashboard();
    void refresh();
    const id = window.setInterval(() => void refresh(), intervalMs);
    const unsubscribe = subscribe((streamEvent) => {
      if (streamEvent.kind === 'event') {
        merge([streamEvent.event]);
      } else {
        void refresh();
      }
    });
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);

  const clear = async (): Promise<void> => {
    await clearEvents();
    seenRef.current.clear();
    setEvents([]);
  };

  return { events, refresh, clear };
}
