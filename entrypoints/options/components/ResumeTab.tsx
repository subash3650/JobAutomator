import { useEffect, useState } from 'react';
import { deleteFile, putFile } from '@/src/storage/idb';
import { loadResumeMeta, saveResumeMeta } from '@/src/storage';
import type { ResumeMeta } from '@/src/shared/types';
import { ImportButton, Section, StatusLine } from './ui';

const RESUME_KEY = 'resume';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ResumeTab() {
  const [meta, setMeta] = useState<ResumeMeta | null>(null);
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<'ok' | 'err' | 'info'>('info');

  useEffect(() => {
    void loadResumeMeta().then(setMeta);
  }, []);

  const importResume = (file: File) => {
    const isPdf = file.type.includes('pdf') || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      setStatus('Please choose a PDF file');
      setTone('err');
      return;
    }
    void file.arrayBuffer().then(async (buffer) => {
      await putFile(RESUME_KEY, buffer);
      const next: ResumeMeta = {
        fileName: file.name,
        size: file.size,
        mime: file.type || 'application/pdf',
        updatedAt: Date.now(),
      };
      await saveResumeMeta(next);
      setMeta(next);
      setStatus('Resume uploaded. It will be attached to every application.');
      setTone('ok');
    });
  };

  const remove = () => {
    void (async () => {
      await deleteFile(RESUME_KEY);
      await browser.storage.local.remove('resumeMeta');
      setMeta(null);
      setStatus('Resume removed');
      setTone('info');
    })();
  };

  return (
    <Section
      title="Resume"
      action={
        <ImportButton accept=".pdf,application/pdf" label="Upload resume.pdf" onFile={importResume} />
      }
    >
      {meta ? (
        <div className="card-row">
          <div>
            <div className="strong">{meta.fileName}</div>
            <div className="muted">
              {formatBytes(meta.size)} · {new Date(meta.updatedAt).toLocaleString()}
            </div>
          </div>
          <button type="button" className="danger" onClick={remove}>
            Remove
          </button>
        </div>
      ) : (
        <p className="hint">No resume uploaded yet. Upload your resume.pdf — it is stored locally and attached to every application.</p>
      )}
      <StatusLine status={status} tone={tone} />
    </Section>
  );
}
