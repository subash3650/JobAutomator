import { useEffect, useState } from 'react';
import { Msg, AgentMsg } from '@/src/messages/protocol';
import type { AgentConfig } from '@/src/shared/types';
import { loadAgentConfig, loadProfile, loadResumeMeta, saveAgentConfig } from '@/src/storage';
import { DEFAULT_AGENT_CONFIG, PLATFORM_LABELS } from '@/src/shared/constants';
import { agentConfigSchema } from '@/src/shared/schemas';
import { parseLocations, parseSearchPhrases, buildSearchUrls } from '@/src/agent/linkedin-search';
import { Section, StatusLine, TextArea, TextField } from './ui';

const REMOTE_OPTIONS = ['on-site', 'hybrid', 'remote'] as const;

type BooleanBehaviorKey =
  | 'autoSubmitEasyApply'
  | 'autoSubmitExternalApply'
  | 'pauseAtReview'
  | 'enableEasyApply'
  | 'enableExternalApply'
  | 'enableLinkedIn'
  | 'enableGreenhouse'
  | 'enableLever'
  | 'enableAshby'
  | 'enableWorkday'
  | 'enableUniversal';

const PLATFORM_TOGGLES: Array<{ key: BooleanBehaviorKey; label: string }> = [
  { key: 'enableLinkedIn', label: PLATFORM_LABELS.linkedin ?? 'LinkedIn' },
  { key: 'enableGreenhouse', label: PLATFORM_LABELS.greenhouse ?? 'Greenhouse' },
  { key: 'enableLever', label: PLATFORM_LABELS.lever ?? 'Lever' },
  { key: 'enableAshby', label: PLATFORM_LABELS.ashby ?? 'Ashby' },
  { key: 'enableWorkday', label: PLATFORM_LABELS.workday ?? 'Workday' },
  { key: 'enableUniversal', label: 'Unknown Websites (Universal Form Engine)' },
];

export function AgentTab() {
  const [config, setConfig] = useState<AgentConfig>(DEFAULT_AGENT_CONFIG);
  const [keywordText, setKeywordText] = useState('');
  const [locationText, setLocationText] = useState('');
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<'ok' | 'err' | 'info'>('info');
  const [diagResult, setDiagResult] = useState<string | null>(null);

  useEffect(() => {
    void loadAgentConfig().then((cfg) => {
      setConfig(cfg);
      setKeywordText(cfg.search.keywords.join('\n'));
      setLocationText(cfg.search.locations.join('\n'));
    });
  }, []);

  const validate = async (): Promise<string[]> => {
    const issues: string[] = [];
    if (parseSearchPhrases(keywordText).length === 0) {
      issues.push('At least one search keyword is required');
    }
    if (parseLocations(locationText).length === 0) {
      issues.push('At least one preferred location is required');
    }
    const [profile, resume] = await Promise.all([loadProfile(), loadResumeMeta()]);
    if (!profile?.email || !profile?.firstName) {
      issues.push('Warning: profile is incomplete — the agent may not be able to autofill application forms');
    }
    if (!resume?.fileName) {
      issues.push('Warning: no resume uploaded — applications will be submitted without a resume');
    }
    return issues;
  };

  const save = async () => {
    const issues = await validate();
    const blockers = issues.filter((i) => i.startsWith('At least'));
    if (blockers.length) {
      setStatus(blockers.join('; '));
      setTone('err');
      return;
    }
    try {
      const parsed = agentConfigSchema.parse(config);
      await saveAgentConfig(parsed);
      const warnings = issues.filter((i) => i.startsWith('Warning:'));
      setStatus(warnings.length ? warnings.join('; ') : 'Agent config saved');
      setTone(warnings.length ? 'info' : 'ok');
    } catch (e) {
      setStatus(`Validation error: ${e instanceof Error ? e.message : String(e)}`);
      setTone('err');
    }
  };

  const runDomDiagnostic = async () => {
    setDiagResult(null);
    setStatus('Running DOM diagnostic...');
    setTone('info');
    try {
      const firstUrl = buildSearchUrls(config.search)[0] ?? 'https://www.linkedin.com/jobs/search/';
      const reply = await browser.runtime.sendMessage({
        type: AgentMsg.DomDiagnostic,
        url: firstUrl,
      });
      if (reply?.ok) {
        const lines = [
          `URL: ${reply.url}`,
          `Total cards: ${reply.totalCardsFound ?? 0}`,
          '--- Card selectors ---',
          ...Object.entries(reply.cardSelectors ?? {}).map(([k, v]) => `${k}: ${v}`),
          '--- Title selectors ---',
          ...Object.entries(reply.titleSelectors ?? {}).map(([k, v]) => `${k}: ${v}`),
          '--- Company selectors ---',
          ...Object.entries(reply.companySelectors ?? {}).map(([k, v]) => `${k}: ${v}`),
          '--- Location selectors ---',
          ...Object.entries(reply.locationSelectors ?? {}).map(([k, v]) => `${k}: ${v}`),
          '--- Easy Apply badge selectors ---',
          ...Object.entries(reply.easyApplyBadgeSelectors ?? {}).map(([k, v]) => `${k}: ${v}`),
        ];
        setDiagResult(lines.join('\n'));
        setStatus('DOM diagnostic complete');
        setTone('ok');
      } else {
        setDiagResult(reply?.error ?? 'Unknown error');
        setStatus('DOM diagnostic failed');
        setTone('err');
      }
    } catch (e) {
      setDiagResult(String(e));
      setStatus('DOM diagnostic error');
      setTone('err');
    }
  };

  const reset = () => {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_AGENT_CONFIG)) as AgentConfig;
    setConfig(fresh);
    setKeywordText(fresh.search.keywords.join('\n'));
    setLocationText(fresh.search.locations.join('\n'));
  };

  const updateSearch = (patch: Partial<AgentConfig['search']>) => {
    setConfig((c) => ({ ...c, search: { ...c.search, ...patch } }));
  };

  const updateBehavior = (patch: Partial<AgentConfig['behavior']>) => {
    setConfig((c) => ({ ...c, behavior: { ...c.behavior, ...patch } }));
  };

  const toggleRemote = (id: (typeof REMOTE_OPTIONS)[number]) => {
    updateSearch({
      remote: config.search.remote.includes(id)
        ? config.search.remote.filter((r) => r !== id)
        : [...config.search.remote, id],
    });
  };

  const togglePlatform = (key: BooleanBehaviorKey) => {
    updateBehavior({ [key]: !config.behavior[key] });
  };

  return (
    <>
    <Section title="Agent — Job Search">
      <p className="hint">
        Configure the autonomous job search. Press <strong>Start Agent</strong> in the popup to open a
        dedicated LinkedIn window, run the search, and collect matching jobs into the queue.
      </p>

      <h3>Search</h3>
      <TextArea
        label="Search keywords"
        value={keywordText}
        placeholder="One search phrase per line
Example:
Java Developer
Software Engineer
Backend Developer"
        onChange={(v) => {
          setKeywordText(v);
          updateSearch({ keywords: parseSearchPhrases(v) });
        }}
      />
      <TextArea
        label="Preferred locations (one per line or comma separated)"
        value={locationText}
        rows={3}
        placeholder="Remote
New York
San Francisco, Austin"
        onChange={(v) => {
          setLocationText(v);
          updateSearch({ locations: parseLocations(v) });
        }}
      />
      <label className="field">
        <span>Max jobs to collect</span>
        <input
          type="number"
          min={1}
          value={String(config.search.maxJobsToCollect)}
          onChange={(e) => updateSearch({ maxJobsToCollect: Math.max(1, Number(e.target.value) || 1) })}
        />
      </label>

      <h3>Remote</h3>
      <div className="checks">
        {REMOTE_OPTIONS.map((id) => (
          <label key={id} className="check">
            <input type="checkbox" checked={config.search.remote.includes(id)} onChange={() => toggleRemote(id)} />
            {id}
          </label>
        ))}
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={config.search.easyApplyOnly}
          onChange={(e) => updateSearch({ easyApplyOnly: e.target.checked })}
        />
        Easy Apply only
      </label>

      <h3>Auto Apply Settings</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={config.behavior.enableEasyApply}
          onChange={(e) => updateBehavior({ enableEasyApply: e.target.checked })}
        />
        Easy Apply
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={config.behavior.enableExternalApply}
          onChange={(e) => updateBehavior({ enableExternalApply: e.target.checked })}
        />
        External Apply
      </label>

      <h3>Platforms</h3>
      <div className="checks">
        {PLATFORM_TOGGLES.map(({ key, label }) => (
          <label key={key} className="check">
            <input type="checkbox" checked={config.behavior[key]} onChange={() => togglePlatform(key)} />
            {label}
          </label>
        ))}
      </div>

      <h3>Auto Submit</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={config.behavior.pauseAtReview}
          onChange={(e) => updateBehavior({ pauseAtReview: e.target.checked })}
        />
        Pause at review (on by default)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={config.behavior.autoSubmitEasyApply}
          onChange={(e) => updateBehavior({ autoSubmitEasyApply: e.target.checked })}
        />
        Auto submit Easy Apply
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={config.behavior.autoSubmitExternalApply}
          onChange={(e) => updateBehavior({ autoSubmitExternalApply: e.target.checked })}
        />
        Auto submit External Apply
      </label>
      {(config.behavior.autoSubmitEasyApply || config.behavior.autoSubmitExternalApply) && (
        <p className="warn">Auto-submit will submit without waiting for review. Use with care.</p>
      )}

      <div className="actions">
        <button type="button" onClick={reset}>
          Reset Defaults
        </button>
        <button type="button" className="primary" onClick={save}>
          Save Agent Config
        </button>
      </div>
      <StatusLine status={status} tone={tone} />
</Section>
      <Section title="DOM Diagnostic">
        <p className="hint">Run a live selector count against the current LinkedIn search page to validate that job cards, titles, companies, locations, and Easy Apply badges are detected correctly.</p>
        <button className="primary" onClick={runDomDiagnostic} disabled={parseSearchPhrases(keywordText).length === 0}>
          Run DOM Diagnostic
        </button>
        {diagResult && (
          <pre style={{ marginTop: '10px', fontSize: '11px', maxHeight: '300px', overflow: 'auto', background: '#f5f5f5', padding: '8px', borderRadius: '4px' }}>
            {diagResult}
          </pre>
        )}
      </Section>
    </>
  );
}
