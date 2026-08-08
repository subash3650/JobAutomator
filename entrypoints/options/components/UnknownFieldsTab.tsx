import { useCallback, useEffect, useState } from 'react';
import type { FailureCapture, LearningDb, UnknownFieldRecord } from '@/src/shared/types';
import { PLATFORM_LABELS } from '@/src/shared/constants';
import {
  clearUnknownFields,
  loadUnknownFields,
} from '@/src/core/unknown-fields';
import { clearLearningDb, learningDbToJson, loadLearningDb } from '@/src/core/learning-db';
import {
  clearFailureCaptures,
  loadFailureCaptures,
} from '@/src/core/failure-capture';
import { DownloadButton, Section, StatusLine } from './ui';

function formatDate(ts: number): string {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString();
}

export function UnknownFieldsTab() {
  const [records, setRecords] = useState<UnknownFieldRecord[]>([]);
  const [learning, setLearning] = useState<LearningDb>({});
  const [captures, setCaptures] = useState<FailureCapture[]>([]);
  const [status, setStatus] = useState('');
  const [snapshot, setSnapshot] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void loadUnknownFields().then(setRecords);
    void loadLearningDb().then(setLearning);
    void loadFailureCaptures().then(setCaptures);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const clearAll = () => {
    if (!window.confirm('Delete all unknown-field records, learning data and failure captures?')) return;
    void clearUnknownFields();
    void clearLearningDb();
    void clearFailureCaptures();
    setStatus('Cleared');
    refresh();
  };

  const learningEntries = Object.values(learning).sort((a, b) => b.count - a.count);

  return (
    <Section
      title="Unknown Fields"
      action={
        <>
          <DownloadButton
            label="Export unknown-fields.json"
            content={learningDbToJson(learning)}
            mime="application/json"
            fileName="unknown-fields.json"
          />
          <button type="button" className="danger" onClick={clearAll}>
            Clear All
          </button>
        </>
      }
    >
      <StatusLine status={status} tone="info" />

      <h3>Recent unknown fields ({records.length})</h3>
      {records.length === 0 ? (
        <p className="hint">No unknown fields recorded yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Label</th>
              <th>Platform</th>
              <th>URL</th>
              <th>Step</th>
              <th>Required</th>
              <th>Seen</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{r.label}</td>
                <td>{PLATFORM_LABELS[r.platform] ?? r.platform}</td>
                <td>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.url}
                  </a>
                </td>
                <td>{r.step}</td>
                <td>{r.required ? 'yes' : 'no'}</td>
                <td>{formatDate(r.timestamp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Learning database ({learningEntries.length} labels)</h3>
      {learningEntries.length === 0 ? (
        <p className="hint">Nothing learned yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Label</th>
              <th>Count</th>
              <th>Last seen</th>
            </tr>
          </thead>
          <tbody>
            {learningEntries.map((e) => (
              <tr key={e.label}>
                <td>{e.label}</td>
                <td>{e.count}</td>
                <td>{formatDate(e.lastSeen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Failure captures ({captures.length})</h3>
      {captures.length === 0 ? (
        <p className="hint">No failures captured yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Platform</th>
              <th>URL</th>
              <th>Step</th>
              <th>Fields</th>
              <th>Unknown</th>
              <th>Time</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {captures.map((c) => (
              <tr key={c.id}>
                <td>{PLATFORM_LABELS[c.platform] ?? c.platform}</td>
                <td>
                  <a href={c.url} target="_blank" rel="noreferrer">
                    {c.url}
                  </a>
                </td>
                <td>{c.step}</td>
                <td>{c.fieldCount}</td>
                <td>{c.unknownFields.join(', ') || '—'}</td>
                <td>{formatDate(c.timestamp)}</td>
                <td>
                  <button type="button" className="small" onClick={() => setSnapshot(snapshot === c.id ? null : c.id)}>
                    {snapshot === c.id ? 'Hide' : 'Snapshot'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {snapshot && captures.find((c) => c.id === snapshot) && (
        <pre className="snapshot">{captures.find((c) => c.id === snapshot)?.domSnapshot}</pre>
      )}
    </Section>
  );
}
