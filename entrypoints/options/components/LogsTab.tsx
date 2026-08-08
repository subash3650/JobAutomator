import { useCallback, useEffect, useState } from 'react';
import type { LogEntry } from '@/src/shared/types';
import { clearLogs, getPersistedLogs } from '@/src/core/logger';
import { DownloadButton, Section } from './ui';

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

export function LogsTab() {
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const refresh = useCallback(() => {
    void getPersistedLogs().then(setLogs);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const clear = () => {
    void clearLogs().then(refresh);
  };

  const text = logs.map((l) => `[${formatTime(l.ts)}] ${l.level.toUpperCase()} ${l.source}: ${l.message}`).join('\n');

  return (
    <Section
      title="Logs"
      action={
        <>
          <DownloadButton label="Export Logs" content={text} mime="text/plain" fileName="job-hunter-logs.txt" />
          <button type="button" className="danger" onClick={clear}>
            Clear
          </button>
        </>
      }
    >
      {logs.length === 0 ? (
        <p className="hint">No logs yet.</p>
      ) : (
        <pre className="log-view">
          {logs
            .slice()
            .reverse()
            .map((l) => `[${formatTime(l.ts)}] ${l.level.toUpperCase()} ${l.source}: ${l.message}`)
            .join('\n')}
        </pre>
      )}
    </Section>
  );
}
