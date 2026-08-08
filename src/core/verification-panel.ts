import type { VerificationInfo } from '@/src/shared/types';
import { PLATFORM_LABELS } from '@/src/shared/constants';

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
.wrap {
  position: fixed; bottom: 12px; right: 12px; z-index: 2147483647;
  width: 320px; background: #fff; color: #1d2226; border: 1px solid #d0d7de;
  border-left: 4px solid #0a66c2; border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.18);
  font-size: 13px; padding: 10px 12px;
}
.head { display: flex; align-items: center; justify-content: space-between; }
.head h2 { margin: 0; font-size: 14px; }
.head button { border: none; background: none; cursor: pointer; font-size: 16px; color: #6b7280; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; }
.row .label { color: #6b7280; }
.row .value { font-weight: 500; word-break: break-word; text-align: right; }
.dry { display: inline-block; margin: 4px 0 0; padding: 1px 8px; border-radius: 999px; background: #fef7e0; color: #8a6d00; font-size: 11px; }
.legend { display: flex; gap: 10px; margin-top: 6px; padding-top: 6px; border-top: 1px solid #eef0f3; font-size: 12px; color: #444; }
.legend .g::before, .legend .y::before, .legend .r::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; }
.legend .g::before { background: #137333; }
.legend .y::before { background: #b26a00; }
.legend .r::before { background: #b3261e; }
`;

let host: HTMLDivElement | null = null;
let lastInfo: VerificationInfo | null = null;

function render(shadow: ShadowRoot, info: VerificationInfo): void {
  shadow.textContent = '';
  const style = document.createElement('style');
  style.textContent = CSS;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';

  const head = document.createElement('div');
  head.className = 'head';
  const title = document.createElement('h2');
  title.textContent = 'Verification';
  const close = document.createElement('button');
  close.textContent = '✕';
  close.addEventListener('click', () => closeVerificationPanel());
  head.append(title, close);
  wrap.appendChild(head);

  const rows: Array<[string, string]> = [
    ['Platform', PLATFORM_LABELS[info.platform] ?? info.platform],
    ['Step', info.stepLabel || '—'],
    ['Fields', String(info.fieldsTotal)],
    ['Filled', String(info.fieldsFilled)],
    ['Missing', String(info.fieldsMissing)],
    ['Unknown', String(info.fieldsUnknown)],
    ['Confidence', `${Math.round(info.confidence)}%`],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'row';
    const l = document.createElement('span');
    l.className = 'label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'value';
    v.textContent = value;
    row.append(l, v);
    wrap.appendChild(row);
  }

  if (info.dryRunSummary) {
    const s = info.dryRunSummary;
    const legend = document.createElement('div');
    legend.className = 'legend';
    const g = document.createElement('span');
    g.className = 'g';
    g.textContent = `${s.known} known`;
    const y = document.createElement('span');
    y.className = 'y';
    y.textContent = `${s.unknown} unknown`;
    const r = document.createElement('span');
    r.className = 'r';
    r.textContent = `${s.requiredUnsupported} required`;
    legend.append(g, y, r);
    wrap.appendChild(legend);
  }

  if (info.dryRun) {
    const tag = document.createElement('span');
    tag.className = 'dry';
    tag.textContent = 'DRY RUN — nothing typed';
    wrap.appendChild(tag);
  }

  shadow.append(style, wrap);
}

export function isVerificationPanelOpen(): boolean {
  return host !== null;
}

export function showVerificationPanel(info: VerificationInfo): void {
  lastInfo = info;
  if (!host) {
    host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    document.documentElement.appendChild(host);
    render(shadow, info);
    return;
  }
  const shadow = host.shadowRoot;
  if (shadow) render(shadow, info);
}

export function closeVerificationPanel(): void {
  if (host) {
    host.remove();
    host = null;
  }
}

export function toggleVerificationPanel(getInfo: () => VerificationInfo | null): boolean {
  if (isVerificationPanelOpen()) {
    closeVerificationPanel();
    return false;
  }
  const info = getInfo();
  if (!info) return false;
  showVerificationPanel(info);
  return true;
}

export function getVerificationInfoSnapshot(): VerificationInfo | null {
  return lastInfo;
}
