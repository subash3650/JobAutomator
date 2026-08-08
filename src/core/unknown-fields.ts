import type { PlatformId, UnknownFieldRecord } from '@/src/shared/types';
import { KEYS } from '@/src/shared/keys';
import { createId } from '@/src/core/tracker';
import { normalizeText } from '@/src/core/field-detector';

const MAX_RECORDS = 200;

function canPersist(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

async function readRecords(): Promise<UnknownFieldRecord[]> {
  if (!canPersist()) return [];
  const result = await browser.storage.local.get(KEYS.unknownFields);
  const stored = result[KEYS.unknownFields];
  return Array.isArray(stored) ? (stored as UnknownFieldRecord[]) : [];
}

async function writeRecords(records: UnknownFieldRecord[]): Promise<void> {
  if (!canPersist()) return;
  await browser.storage.local.set({ [KEYS.unknownFields]: records });
}

function signature(record: Pick<UnknownFieldRecord, 'label' | 'placeholder' | 'name' | 'url' | 'platform'>): string {
  return normalizeText(`${record.label}|${record.placeholder}|${record.name}|${record.url}|${record.platform}`);
}

export async function recordUnknownField(input: {
  label: string;
  placeholder: string;
  name: string;
  url: string;
  platform: PlatformId;
  step: number;
  required: boolean;
}): Promise<void> {
  const records = await readRecords();
  if (records.some((r) => signature(r) === signature(input))) return;
  const record: UnknownFieldRecord = {
    id: createId(),
    ...input,
    timestamp: Date.now(),
  };
  await writeRecords([record, ...records].slice(0, MAX_RECORDS));
}

export async function loadUnknownFields(): Promise<UnknownFieldRecord[]> {
  return readRecords();
}

export async function clearUnknownFields(): Promise<void> {
  await writeRecords([]);
}
