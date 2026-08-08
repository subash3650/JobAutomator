import type { FailureCapture, PlatformId } from '@/src/shared/types';
import { KEYS } from '@/src/shared/keys';
import { createId } from '@/src/core/tracker';

const MAX_CAPTURES = 20;

function canPersist(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

async function readCaptures(): Promise<FailureCapture[]> {
  if (!canPersist()) return [];
  const result = await browser.storage.local.get(KEYS.failureCaptures);
  const stored = result[KEYS.failureCaptures];
  return Array.isArray(stored) ? (stored as FailureCapture[]) : [];
}

async function writeCaptures(captures: FailureCapture[]): Promise<void> {
  if (!canPersist()) return;
  await browser.storage.local.set({ [KEYS.failureCaptures]: captures });
}

export interface FailureCaptureInput {
  platform: PlatformId;
  url: string;
  step: number;
  status: string;
  fieldCount: number;
  unknownFields: string[];
  domSnapshot: string;
}

export async function saveFailureCapture(input: FailureCaptureInput): Promise<void> {
  const captures = await readCaptures();
  const capture: FailureCapture = {
    id: createId(),
    ...input,
    timestamp: Date.now(),
  };
  await writeCaptures([capture, ...captures].slice(0, MAX_CAPTURES));
}

export async function loadFailureCaptures(): Promise<FailureCapture[]> {
  return readCaptures();
}

export async function clearFailureCaptures(): Promise<void> {
  await writeCaptures([]);
}

export function captureDomSnapshot(scope: Element | Document, maxLength = 50000): string {
  if (scope instanceof Document) return scope.documentElement.outerHTML.slice(0, maxLength);
  return scope.outerHTML.slice(0, maxLength);
}
