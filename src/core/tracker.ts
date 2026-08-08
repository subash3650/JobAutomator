import type { ApplicationRecord, ApplicationStatus } from '@/src/shared/types';
import { loadApplications, saveApplications } from '@/src/storage';

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function getApplications(): Promise<ApplicationRecord[]> {
  return loadApplications();
}

export async function findApplicationByUrl(url: string): Promise<ApplicationRecord | undefined> {
  const all = await loadApplications();
  return all.find((a) => a.url === url);
}

export async function addApplication(record: ApplicationRecord): Promise<ApplicationRecord> {
  const all = await loadApplications();
  if (all.some((a) => a.url === record.url)) {
    throw new Error('Application for this URL already exists');
  }
  const next = [record, ...all];
  await saveApplications(next);
  return record;
}

export async function updateApplicationStatus(id: string, status: ApplicationStatus): Promise<void> {
  const all = await loadApplications();
  const next = all.map((a) => (a.id === id ? { ...a, status } : a));
  await saveApplications(next);
}

export async function removeApplication(id: string): Promise<void> {
  const all = await loadApplications();
  await saveApplications(all.filter((a) => a.id !== id));
}

export async function clearApplications(): Promise<void> {
  await saveApplications([]);
}

export function applicationsToCsv(records: ApplicationRecord[]): string {
  const header = ['Run', 'Run Date', 'Search Phrase', 'Company', 'Role', 'Platform', 'Type', 'Date', 'Status', 'Step', 'Skip Reason', 'Duration (s)', 'Attempts', 'URL', 'Notes'];
  const rows = records.map((a) =>
    [
      a.runId ?? '',
      a.runDate ?? '',
      a.searchPhrase ?? '',
      a.company,
      a.role,
      a.platform,
      a.applyType ?? '',
      new Date(a.appliedAt).toISOString(),
      a.status,
      a.step ?? '',
      a.skipReason ?? '',
      a.durationMs != null ? Math.round(a.durationMs / 1000) : '',
      a.attempts ?? '',
      a.url,
      a.notes,
    ]
      .map((v) => {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}
