import type { AtsDetection, DictionaryEntry, FormHints, PlatformId, StepInfo } from '@/src/shared/types';

export interface AtsAdapter {
  id: PlatformId;
  matches(url: URL): boolean;
  detect(doc: Document, url: URL): AtsDetection | null;
  formHints?(): FormHints;
  fieldHints?(): DictionaryEntry[];
  currentStep?(doc: Document): StepInfo | null;
}

export function isNodeList(value: unknown): value is NodeListOf<Element> {
  return !!value && typeof (value as NodeListOf<Element>).length === 'number' && 'item' in (value as NodeListOf<Element>);
}
