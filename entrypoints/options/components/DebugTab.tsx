import { useCallback, useEffect, useState } from 'react';
import { AgentMsg } from '@/src/messages/protocol';
import type { AgentStateReply } from '@/src/messages/protocol';
import type { AgentDebugState, AgentStageEntry, QueueItem, RunSession, TimelineEntry } from '@/src/shared/types';
import { AGENT_STAGE_LABELS } from '@/src/shared/constants';
import { RunSessionManager, debugReportToJson, timelineToCsv, timelineToJson } from '@/src/core/run-session';
import { sanitizeJobTitle } from '@/src/agent/linkedin-search';
import { DownloadButton, Section, StatusLine } from './ui';

const runManager = new RunSessionManager();

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString();
}

function formatDuration(ms: number): string {
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

export function DebugTab() {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [run, setRun] = useState<RunSession | null>(null);
  const [runs, setRuns] = useState<RunSession[]>([]);
  const [stage, setStage] = useState<AgentStageEntry | null>(null);
  const [currentJob, setCurrentJob] = useState<QueueItem | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [debug, setDebug] = useState<AgentDebugState | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [filter, setFilter] = useState<'current' | 'all'>('current');

  const refresh = useCallback(() => {
    void (async () => {
      const [enabledNow, runsNow, runNow] = await Promise.all([
        runManager.isDebugEnabled(),
        runManager.list(),
        runManager.getActiveRun(),
      ]);
      setEnabled(enabledNow);
      setRuns(runsNow);
      setRun(runNow);
      try {
        const reply = (await browser.runtime.sendMessage({ type: AgentMsg.GetState })) as AgentStateReply;
        if (reply?.ok) {
          setDebug(reply.debug ?? null);
          setStage(reply.stage ?? null);
          setCurrentJob(reply.currentJob ?? null);
          setCurrentUrl(reply.state?.currentUrl ?? null);
        }
      } catch {
        /* background unavailable */
      }
      setTimeline(await runManager.timelineFor(filter === 'current' ? runNow?.id : undefined));
    })();
  }, [filter]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  const toggle = (value: boolean) => {
    void (async () => {
      await runManager.setDebugEnabled(value);
      setEnabled(value);
      setStatus(value ? 'Debug mode enabled — timeline recording active' : 'Debug mode disabled');
    })();
  };

  return (
    <Section
      title="Developer Debug Mode"
      action={
        <>
          <DownloadButton label="timeline.json" content={timelineToJson(timeline)} mime="application/json" fileName="timeline.json" />
          <DownloadButton label="timeline.csv" content={timelineToCsv(timeline)} mime="text/csv" fileName="timeline.csv" />
          <DownloadButton
            label="debug-report.json"
            content={debugReportToJson(runs, timeline, filter === 'current' ? run?.id : undefined)}
            mime="application/json"
            fileName="debug-report.json"
          />
        </>
      }
    >
      <label className="check">
        <input type="checkbox" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
        <span>{enabled ? 'Timeline recording ON' : 'Timeline recording OFF'}</span>
      </label>
      <StatusLine status={status ?? ''} tone={enabled ? 'ok' : 'err'} />

      <h3>Live state</h3>
      <table>
        <tbody>
          <tr>
            <td>Run</td>
            <td>
              {run?.id ?? '—'} {run ? `(${run.status})` : ''}
            </td>
          </tr>
          <tr>
            <td>Stage</td>
            <td>{stage ? (AGENT_STAGE_LABELS[stage.stage] ?? stage.stage) : '—'}</td>
          </tr>
          <tr>
            <td>Action</td>
            <td>{stage?.detail ?? '—'}</td>
          </tr>
          <tr>
            <td>Company</td>
            <td>{currentJob?.company || '—'}</td>
          </tr>
          <tr>
            <td>Role</td>
            <td>{currentJob ? sanitizeJobTitle(currentJob.title) : '—'}</td>
          </tr>
          <tr>
            <td>URL</td>
            <td>{currentUrl ?? currentJob?.url ?? '—'}</td>
          </tr>
          <tr>
            <td>Queue position</td>
            <td>{debug?.queuePosition ?? '—'}</td>
          </tr>
          <tr>
            <td>Search phrase</td>
            <td>{debug?.searchPhrase ?? '—'}</td>
          </tr>
          <tr>
            <td>Elapsed</td>
            <td>{debug?.elapsedMs ? formatDuration(debug.elapsedMs) : '—'}</td>
          </tr>
          <tr>
            <td>Last success</td>
            <td>
              {debug?.lastSuccess
                ? `${debug.lastSuccess.company ?? ''} ${debug.lastSuccess.title}`.trim() || '—'
                : '—'}
            </td>
          </tr>
          <tr>
            <td>Last failure</td>
            <td>
              {debug?.lastFailure
                ? `${debug.lastFailure.company ?? ''} ${debug.lastFailure.title}`.trim() +
                  (debug.lastFailure.reason ? ` — ${debug.lastFailure.reason}` : '')
                : '—'}
            </td>
          </tr>
        </tbody>
      </table>

      <h3>Timeline</h3>
      <div className="actions">
        <select value={filter} onChange={(e) => setFilter(e.target.value as 'current' | 'all')}>
          <option value="current">Current run</option>
          <option value="all">All runs</option>
        </select>
        <span className="hint">{timeline.length} entries</span>
      </div>

      {timeline.length === 0 ? (
        <p className="hint">
          {enabled
            ? 'No timeline entries yet. Start the agent to begin recording.'
            : 'Enable timeline recording to collect agent actions.'}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Elapsed</th>
              <th>Stage</th>
              <th>Action</th>
              <th>Result</th>
              <th>Job</th>
              <th>Platform</th>
              <th>Duration</th>
              <th>Capture</th>
            </tr>
          </thead>
          <tbody>
            {timeline
              .slice()
              .reverse()
              .map((e) => (
                <tr key={e.id}>
                  <td>{formatTime(e.ts)}</td>
                  <td>{Math.round(e.elapsedMs / 1000)}s</td>
                  <td>{AGENT_STAGE_LABELS[e.stage] ?? e.stage}</td>
                  <td>{e.action ?? '—'}</td>
                  <td>{e.result}</td>
                  <td>
                    {e.company
                      ? `${e.company}${e.role ? ` · ${sanitizeJobTitle(e.role)}` : ''}`
                      : '—'}
                  </td>
                  <td>{e.platform ?? '—'}</td>
                  <td>{e.durationMs != null ? `${Math.round(e.durationMs / 1000)}s` : '—'}</td>
                  <td>{e.debug?.screenshot || e.debug?.domSnapshot ? 'yes' : '—'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}
