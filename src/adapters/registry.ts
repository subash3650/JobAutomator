import type { AtsAdapter } from './types';
import { linkedinAdapter } from './linkedin';
import { greenhouseAdapter } from './greenhouse';
import { universalAdapter } from './universal';
import type { AtsDetection } from '@/src/shared/types';

const ADAPTERS: AtsAdapter[] = [greenhouseAdapter, linkedinAdapter];

export function getAdapterForUrl(url: URL): AtsAdapter | null {
  return ADAPTERS.find((adapter) => adapter.matches(url)) ?? null;
}

export function getAdapterForUrlOrUniversal(url: URL): AtsAdapter {
  return getAdapterForUrl(url) ?? universalAdapter;
}

export { universalAdapter };

export function getAdapterById(id: string): AtsAdapter | null {
  return ADAPTERS.find((adapter) => adapter.id === id) ?? null;
}

export function listAdapters(): AtsAdapter[] {
  return ADAPTERS;
}

export function detectPage(doc: Document, urlString: string): AtsDetection | null {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }
  const adapter = getAdapterForUrl(url);
  if (!adapter) return null;
  return adapter.detect(doc, url);
}
