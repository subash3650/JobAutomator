import { useCallback, useEffect, useState } from 'react';
import type { ApplicationRecord } from '@/src/shared/types';
import { PLATFORM_LABELS, SKIP_REASON_LABELS } from '@/src/shared/constants';
import { applicationsToCsv, clearApplications, getApplications, removeApplication } from '@/src/core/tracker';
import { DownloadButton, Section } from './ui';

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function formatSkipReason(reason?: string): string {
  if (!reason) return '';
  return SKIP_REASON_LABELS[reason] ?? reason;
}

export function TrackerTab() {
  const [records, setRecords] = useState<ApplicationRecord[]>([]);

  const refresh = useCallback(() => {
    void getApplications().then(setRecords);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const remove = (id: string) => {
    void removeApplication(id).then(refresh);
  };

  const clearAll = () => {
    if (window.confirm('Delete all tracked applications?')) {
      void clearApplications().then(refresh);
    }
  };

  return (
    <Section
      title="Application Tracker"
      action={
        <>
          <DownloadButton
            label="Export CSV"
            content={applicationsToCsv(records)}
            mime="text/csv"
            fileName="applications.csv"
          />
          <button type="button" className="danger" onClick={clearAll}>
            Clear All
          </button>
        </>
      }
    >
      {records.length === 0 ? (
        <p className="hint">No applications tracked yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Run</th>
              <th>Search Phrase</th>
              <th>Company</th>
              <th>Role</th>
              <th>Platform</th>
              <th>Type</th>
              <th>Step</th>
              <th>Status</th>
              <th>Skip Reason</th>
              <th>Duration</th>
              <th>Attempts</th>
              <th>Screenshot</th>
              <th>URL</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{formatDate(r.appliedAt)}</td>
                <td>{r.runId ?? '—'}</td>
                <td>{r.searchPhrase ?? '—'}</td>
                <td>{r.company}</td>
                <td>{r.role}</td>
                <td>{PLATFORM_LABELS[r.platform] ?? r.platform}</td>
                <td>{r.applyType === 'easy-apply' ? 'Easy Apply' : r.applyType === 'external' ? 'External' : '—'}</td>
                <td>{r.step ?? '—'}</td>
                <td>{r.status}</td>
                <td>{formatSkipReason(r.skipReason) || (r.failureReason ?? '—')}</td>
                <td>{r.durationMs != null ? `${Math.round(r.durationMs / 1000)}s` : '—'}</td>
                <td>{r.attempts ?? '—'}</td>
                <td>
                  {r.screenshot ? (
                    <a href={r.screenshot} target="_blank" rel="noreferrer">
                      view
                    </a>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.url}
                  </a>
                </td>
                <td>
                  <button type="button" className="danger small" onClick={() => remove(r.id)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}
