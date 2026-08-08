import type { LearningDb } from '@/src/shared/types';
import { KEYS } from '@/src/shared/keys';
import { normalizeText } from '@/src/core/field-detector';

function canPersist(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

async function readDb(): Promise<LearningDb> {
  if (!canPersist()) return {};
  const result = await browser.storage.local.get(KEYS.learningDb);
  const stored = result[KEYS.learningDb];
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as LearningDb) : {};
}

async function writeDb(db: LearningDb): Promise<void> {
  if (!canPersist()) return;
  await browser.storage.local.set({ [KEYS.learningDb]: db });
}

export async function recordUnknownLabel(label: string): Promise<void> {
  const trimmed = label.trim();
  const key = normalizeText(trimmed) || trimmed.toLowerCase();
  if (!key) return;
  const db = await readDb();
  const now = Date.now();
  const existing = db[key];
  db[key] = {
    label: trimmed,
    count: (existing?.count ?? 0) + 1,
    firstSeen: existing?.firstSeen ?? now,
    lastSeen: now,
  };
  await writeDb(db);
}

export async function loadLearningDb(): Promise<LearningDb> {
  return readDb();
}

export async function clearLearningDb(): Promise<void> {
  await writeDb({});
}

export function learningDbToJson(db: LearningDb): string {
  const entries = Object.values(db).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return JSON.stringify(entries, null, 2);
}
