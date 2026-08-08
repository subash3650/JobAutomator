import type { DetectedField, FieldType, FillReport } from '@/src/shared/types';
import { FIELD_TYPE_LABELS, MIN_FILL_CONFIDENCE } from '@/src/shared/constants';
import { makeTypeOptions } from '@/src/core/field-mapper';
import { saveFieldOverride } from '@/src/core/overrides';
import { normalizeText } from '@/src/core/field-detector';

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
.wrap {
  position: fixed; top: 12px; right: 12px; z-index: 2147483647;
  width: 360px; max-height: calc(100vh - 24px); overflow: auto;
  background: #fff; color: #1d2226; border: 1px solid #d0d7de; border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.18); font-size: 13px;
}
.head { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid #eef0f3; }
.head h2 { margin: 0; font-size: 14px; }
.head button { border: none; background: none; cursor: pointer; font-size: 16px; color: #6b7280; }
.summary { display: flex; gap: 10px; padding: 8px 12px; border-bottom: 1px solid #eef0f3; }
.summary .chip { padding: 2px 8px; border-radius: 999px; font-size: 12px; }
.filled { background: #e6f4ea; color: #137333; }
.skipped { background: #fef7e0; color: #8a6d00; }
.unknown { background: #f1f3f4; color: #5f6368; }
.err { background: #fce8e6; color: #b3261e; }
ul { list-style: none; margin: 0; padding: 6px 0; }
li { padding: 6px 12px; border-bottom: 1px solid #f4f6f8; }
li:last-child { border-bottom: none; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.row .label { font-weight: 500; word-break: break-word; }
.badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; white-space: nowrap; }
.badge.ok { background: #e6f4ea; color: #137333; }
.badge.warn { background: #fef7e0; color: #8a6d00; }
.badge.none { background: #f1f3f4; color: #5f6368; }
.badge.bad { background: #fce8e6; color: #b3261e; }
.meta { color: #6b7280; font-size: 12px; margin-top: 2px; }
.mapper { display: flex; gap: 6px; margin-top: 6px; align-items: center; }
.mapper select { flex: 1; border: 1px solid #c8ccd0; border-radius: 6px; padding: 4px 6px; font-size: 12px; }
.mapper button { border: 1px solid #c8ccd0; background: #fff; border-radius: 6px; padding: 4px 10px; cursor: pointer; font-size: 12px; }
.mapper button.primary { background: #0a66c2; color: #fff; border-color: #0a66c2; }
.saved { color: #137333; font-size: 12px; margin-top: 4px; }
.empty { padding: 16px 12px; color: #6b7280; text-align: center; }
`;

let host: HTMLDivElement | null = null;

function badgeFor(field: DetectedField): { cls: string; text: string } {
  if (field.status === 'filled') return { cls: 'ok', text: 'filled' };
  if (field.status === 'error') return { cls: 'bad', text: 'error' };
  if (field.type === 'unknown') return { cls: 'none', text: 'unknown' };
  if (field.confidence < MIN_FILL_CONFIDENCE) return { cls: 'warn', text: `low ${field.confidence}` };
  return { cls: 'none', text: `${field.type} ${field.confidence}` };
}

function makeMapper(field: DetectedField): HTMLElement {
  const box = document.createElement('div');
  box.className = 'mapper';
  const select = document.createElement('select');
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'Map to...';
  select.appendChild(none);
  for (const type of makeTypeOptions()) {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = FIELD_TYPE_LABELS[type];
    select.appendChild(option);
  }
  const save = document.createElement('button');
  save.className = 'primary';
  save.textContent = 'Save';
  save.addEventListener('click', () => {
    const type = select.value as FieldType;
    if (!type) return;
    void saveFieldOverride(normalizeText(field.label), type).then(() => {
      const note = document.createElement('div');
      note.className = 'saved';
      note.textContent = 'Saved — will apply on next autofill.';
      box.replaceWith(note);
    });
  });
  box.append(select, save);
  return box;
}

function render(getFields: () => DetectedField[], getReport: () => FillReport | null, shadow: ShadowRoot): void {
  shadow.textContent = '';
  const style = document.createElement('style');
  style.textContent = CSS;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';

  const head = document.createElement('div');
  head.className = 'head';
  const title = document.createElement('h2');
  title.textContent = 'Detected Fields';
  const close = document.createElement('button');
  close.textContent = '✕';
  close.addEventListener('click', () => closeInspector());
  head.append(title, close);
  wrap.appendChild(head);

  const report = getReport();
  if (report) {
    const summary = document.createElement('div');
    summary.className = 'summary';
    const chips: Array<[string, string]> = [
      ['filled', `Filled ${report.filled}`],
      ['skipped', `Skipped ${report.skipped}`],
      ['err', `Errors ${report.errors}`],
    ];
    for (const [cls, text] of chips) {
      const chip = document.createElement('span');
      chip.className = `chip ${cls}`;
      chip.textContent = text;
      summary.appendChild(chip);
    }
    wrap.appendChild(summary);
  }

  const fields = getFields();
  if (fields.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No form fields detected on this page.';
    wrap.appendChild(empty);
  } else {
    const ul = document.createElement('ul');
    for (const field of fields) {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'row';
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = field.label || '(no label)';
      const badge = badgeFor(field);
      const chip = document.createElement('span');
      chip.className = `badge ${badge.cls}`;
      chip.textContent = badge.text;
      row.append(label, chip);
      li.appendChild(row);
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${FIELD_TYPE_LABELS[field.type] ?? field.type} · ${field.required ? 'required' : 'optional'}`;
      li.appendChild(meta);
      if (field.note) {
        const note = document.createElement('div');
        note.className = 'meta';
        note.textContent = field.note;
        li.appendChild(note);
      }
      if (field.type === 'unknown' || field.confidence < MIN_FILL_CONFIDENCE) {
        li.appendChild(makeMapper(field));
      }
      ul.appendChild(li);
    }
    wrap.appendChild(ul);
  }

  shadow.append(style, wrap);
}

export function isInspectorOpen(): boolean {
  return host !== null;
}

export function openInspector(getFields: () => DetectedField[], getReport: () => FillReport | null): void {
  closeInspector();
  host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);
  render(getFields, getReport, shadow);
}

export function closeInspector(): void {
  if (host) {
    host.remove();
    host = null;
  }
}

export function toggleInspector(getFields: () => DetectedField[], getReport: () => FillReport | null): boolean {
  if (isInspectorOpen()) {
    closeInspector();
    return false;
  }
  openInspector(getFields, getReport);
  return true;
}
