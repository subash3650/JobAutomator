import type { ApplyCandidate } from '@/src/shared/types';

export interface DebugCaptureInput {
  url: string;
  pageTitle: string;
  detectedMethod: string;
  confidence: number;
  candidates: ApplyCandidate[];
  reason?: string;
  domSnapshot?: string;
  screenshot?: string | null;
}

export interface DebugCaptureResult {
  jsonFile?: string;
  pngFile?: string;
  error?: string;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function timestampToken(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function slugify(input: string, fallback: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return slug || fallback;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'page';
  }
}

export function buildDebugFileName(input: DebugCaptureInput, ts: number, index = 0): string {
  const host = hostOf(input.url);
  const keyword = slugify(input.pageTitle || host, host);
  const base = `${timestampToken(ts)}_${host}_${keyword}`;
  return index > 0 ? `${base}_${index}` : base;
}

function downloadsAvailable(): boolean {
  try {
    return typeof browser !== 'undefined' && !!browser.downloads?.download;
  } catch {
    return false;
  }
}

function downloadViaUrl(url: string, filename: string): Promise<void> {
  return browser.downloads.download({ url, filename: `debug/${filename}`, saveAs: false }).then(
    () => undefined,
    () => undefined,
  );
}

export async function saveDebugCapture(input: DebugCaptureInput): Promise<DebugCaptureResult> {
  if (!downloadsAvailable()) return { error: 'downloads API unavailable' };
  const ts = Date.now();
  const base = buildDebugFileName(input, ts);
  try {
    const json = JSON.stringify(
      {
        timestamp: new Date(ts).toISOString(),
        url: input.url,
        pageTitle: input.pageTitle,
        detectedMethod: input.detectedMethod,
        confidence: input.confidence,
        reason: input.reason ?? '',
        visibleButtons: input.candidates,
        domSnapshot: input.domSnapshot ?? '',
      },
      null,
      2,
    );
    const jsonBlob = new Blob([json], { type: 'application/json' });
    const jsonUrl = URL.createObjectURL(jsonBlob);
    const jsonFile = `${base}.json`;
    await downloadViaUrl(jsonUrl, jsonFile).finally(() => {
      setTimeout(() => URL.revokeObjectURL(jsonUrl), 60000);
    });

    let pngFile: string | undefined;
    if (input.screenshot && /^data:image\/png/i.test(input.screenshot)) {
      pngFile = `${base}.png`;
      await downloadViaUrl(input.screenshot, pngFile);
    }
    return { jsonFile, pngFile };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
