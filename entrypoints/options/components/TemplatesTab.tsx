import { useEffect, useState } from 'react';
import type { Templates } from '@/src/shared/types';
import { loadTemplates, saveTemplates } from '@/src/storage';
import { DEFAULT_TEMPLATES } from '@/src/shared/constants';
import { templatesSchema } from '@/src/shared/schemas';
import { DownloadButton, ImportButton, Section, StatusLine } from './ui';

export function TemplatesTab() {
  const [templates, setTemplates] = useState<Templates>({});
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<'ok' | 'err' | 'info'>('info');

  useEffect(() => {
    void loadTemplates().then(setTemplates);
  }, []);

  const keys = Object.keys(templates).sort();

  const importJson = (file: File) => {
    void file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        const parsed = templatesSchema.parse(data);
        setTemplates(parsed);
        setStatus('Templates loaded from file');
        setTone('ok');
      } catch (e) {
        setStatus(`Invalid templates.json: ${e instanceof Error ? e.message : String(e)}`);
        setTone('err');
      }
    });
  };

  const save = () => {
    try {
      templatesSchema.parse(templates);
      void saveTemplates(templates).then(() => {
        setStatus('Templates saved');
        setTone('ok');
      });
    } catch (e) {
      setStatus(`Validation error: ${e instanceof Error ? e.message : String(e)}`);
      setTone('err');
    }
  };

  const reset = () => {
    setTemplates(DEFAULT_TEMPLATES);
  };

  const addKey = () => {
    const base = 'new_template';
    let key = base;
    let i = 1;
    while (key in templates) {
      key = `${base}_${i}`;
      i += 1;
    }
    setTemplates((t) => ({ ...t, [key]: '' }));
  };

  return (
    <Section
      title="Answer Templates"
      action={
        <>
          <ImportButton accept=".json,application/json" label="Import templates.json" onFile={importJson} />
          <DownloadButton
            label="Export JSON"
            content={JSON.stringify(templates, null, 2)}
            mime="application/json"
            fileName="templates.json"
          />
        </>
      }
    >
      <p className="hint">
        Questions are matched by keywords in the application form and answered from these templates. No AI is used.
      </p>
      {keys.length === 0 && <p className="hint">No templates yet. Import templates.json or add a template.</p>}
      {keys.map((key) => (
        <label key={key} className="field">
          <span>{key}</span>
          <textarea
            rows={3}
            value={templates[key] ?? ''}
            onChange={(e) => setTemplates((t) => ({ ...t, [key]: e.target.value }))}
          />
          <button
            type="button"
            className="danger small"
            onClick={() => {
              const next = { ...templates };
              delete next[key];
              setTemplates(next);
            }}
          >
            Remove
          </button>
        </label>
      ))}
      <div className="actions">
        <button type="button" onClick={addKey}>
          Add Template
        </button>
        <button type="button" onClick={reset}>
          Reset Defaults
        </button>
        <button type="button" className="primary" onClick={save}>
          Save Templates
        </button>
      </div>
      <StatusLine status={status} tone={tone} />
    </Section>
  );
}
