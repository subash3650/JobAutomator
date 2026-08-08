import type { FieldOverrides, FieldType } from '@/src/shared/types';
import { KEYS } from '@/src/shared/keys';

function canPersist(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

export async function loadFieldOverrides(): Promise<FieldOverrides> {
  if (!canPersist()) return {};
  const result = await browser.storage.local.get(KEYS.fieldOverrides);
  const stored = result[KEYS.fieldOverrides] as FieldOverrides | undefined;
  return stored && typeof stored === 'object' ? stored : {};
}

export async function saveFieldOverride(signature: string, type: FieldType): Promise<FieldOverrides> {
  const current = await loadFieldOverrides();
  const next = { ...current, [signature]: type };
  if (canPersist()) {
    await browser.storage.local.set({ [KEYS.fieldOverrides]: next });
  }
  return next;
}

export async function removeFieldOverride(signature: string): Promise<FieldOverrides> {
  const current = await loadFieldOverrides();
  const next = { ...current };
  delete next[signature];
  if (canPersist()) {
    await browser.storage.local.set({ [KEYS.fieldOverrides]: next });
  }
  return next;
}

export async function clearFieldOverrides(): Promise<void> {
  if (canPersist()) {
    await browser.storage.local.remove(KEYS.fieldOverrides);
  }
}
