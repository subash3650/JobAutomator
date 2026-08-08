import { useEffect, useState } from 'react';
import type { AppConfig } from '@/src/shared/types';
import { loadConfig, saveConfig } from '@/src/storage';
import { DEFAULT_CONFIG } from '@/src/shared/constants';
import { configSchema } from '@/src/shared/schemas';
import { DownloadButton, ImportButton, Section, StatusLine } from './ui';

const PLATFORM_IDS = ['linkedin', 'greenhouse', 'lever', 'ashby', 'workday'] as const;

export function ConfigTab() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<'ok' | 'err' | 'info'>('info');

  useEffect(() => {
    void loadConfig().then(setConfig);
  }, []);

  const importJson = (file: File) => {
    void file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        const parsed = configSchema.parse(data);
        setConfig(parsed);
        setStatus('Config loaded from file');
        setTone('ok');
      } catch (e) {
        setStatus(`Invalid config.json: ${e instanceof Error ? e.message : String(e)}`);
        setTone('err');
      }
    });
  };

  const save = () => {
    try {
      configSchema.parse(config);
      void saveConfig(config).then(() => {
        setStatus('Config saved');
        setTone('ok');
      });
    } catch (e) {
      setStatus(`Validation error: ${e instanceof Error ? e.message : String(e)}`);
      setTone('err');
    }
  };

  const reset = () => setConfig(JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as AppConfig);

  const togglePlatform = (id: (typeof PLATFORM_IDS)[number]) => {
    setConfig((c) => ({
      ...c,
      enabledPlatforms: c.enabledPlatforms.includes(id)
        ? c.enabledPlatforms.filter((p) => p !== id)
        : [...c.enabledPlatforms, id],
    }));
  };

  return (
    <Section
      title="Config"
      action={
        <>
          <ImportButton accept=".json,application/json" label="Import config.json" onFile={importJson} />
          <DownloadButton label="Export JSON" content={JSON.stringify(config, null, 2)} mime="application/json" fileName="config.json" />
        </>
      }
    >
      <label className="check">
        <input
          type="checkbox"
          checked={config.autoSubmit}
          onChange={(e) => setConfig((c) => ({ ...c, autoSubmit: e.target.checked }))}
        />
        Auto-submit applications
      </label>
      {config.autoSubmit && <p className="warn">Auto-submit will submit the form without waiting for your review. Use with care.</p>}

      <label className="check">
        <input
          type="checkbox"
          checked={config.pauseBeforeSubmit}
          onChange={(e) => setConfig((c) => ({ ...c, pauseBeforeSubmit: e.target.checked }))}
        />
        Pause before final submission
      </label>

      <label className="check">
        <input
          type="checkbox"
          checked={config.dryRun}
          onChange={(e) => setConfig((c) => ({ ...c, dryRun: e.target.checked }))}
        />
        Dry-run mode (highlight only, never type or click)
      </label>
      {config.dryRun && <p className="warn">Dry-run highlights fields with colors and never fills or clicks anything.</p>}

      <label className="check">
        <input
          type="checkbox"
          checked={config.verificationMode}
          onChange={(e) => setConfig((c) => ({ ...c, verificationMode: e.target.checked }))}
        />
        Show live verification panel during autofill
      </label>

      <h3>Timing</h3>
      <div className="grid">
        <label className="field">
          <span>Fill delay (ms)</span>
          <input
            type="number"
            min={0}
            value={config.timing.fillDelayMs}
            onChange={(e) => setConfig((c) => ({ ...c, timing: { ...c.timing, fillDelayMs: Number(e.target.value) } }))}
          />
        </label>
        <label className="field">
          <span>Next-step delay (ms)</span>
          <input
            type="number"
            min={0}
            value={config.timing.nextStepDelayMs}
            onChange={(e) => setConfig((c) => ({ ...c, timing: { ...c.timing, nextStepDelayMs: Number(e.target.value) } }))}
          />
        </label>
        <label className="field">
          <span>Jitter (ms)</span>
          <input
            type="number"
            min={0}
            value={config.timing.jitterMs}
            onChange={(e) => setConfig((c) => ({ ...c, timing: { ...c.timing, jitterMs: Number(e.target.value) } }))}
          />
        </label>
      </div>

      <h3>Enabled Platforms</h3>
      <div className="checks">
        {PLATFORM_IDS.map((id) => (
          <label key={id} className="check">
            <input type="checkbox" checked={config.enabledPlatforms.includes(id)} onChange={() => togglePlatform(id)} />
            {id}
          </label>
        ))}
      </div>

      <div className="actions">
        <button type="button" onClick={reset}>
          Reset Defaults
        </button>
        <button type="button" className="primary" onClick={save}>
          Save Config
        </button>
      </div>
      <StatusLine status={status} tone={tone} />
    </Section>
  );
}
