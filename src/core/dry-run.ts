import type { DetectedField, DryRunSummary } from '@/src/shared/types';

const ATTR = 'data-ajh-dry';

const KINDS = {
  green: { outline: '2px solid #137333', background: 'rgba(19, 115, 51, 0.08)' },
  yellow: { outline: '2px solid #b26a00', background: 'rgba(178, 106, 0, 0.08)' },
  red: { outline: '2px solid #b3261e', background: 'rgba(179, 38, 30, 0.08)' },
} as const;

export type DryRunKind = keyof typeof KINDS;

export function markDryRunHighlight(el: Element, kind: DryRunKind): void {
  if (!(el instanceof HTMLElement)) return;
  const style = KINDS[kind];
  el.style.outline = style.outline;
  el.style.outlineOffset = '2px';
  el.style.background = style.background;
  el.setAttribute(ATTR, kind);
}

export function clearDryRunHighlights(root: ParentNode = document): void {
  const marked = root.querySelectorAll(`[${ATTR}]`);
  for (const el of Array.from(marked)) {
    if (!(el instanceof HTMLElement)) continue;
    el.style.outline = '';
    el.style.outlineOffset = '';
    el.style.background = '';
    el.removeAttribute(ATTR);
  }
}

export function summarizeDryRun(fields: DetectedField[]): DryRunSummary {
  let known = 0;
  let unknown = 0;
  let requiredUnsupported = 0;
  for (const field of fields) {
    if (field.status === 'filled') known += 1;
    else if (field.status === 'error') requiredUnsupported += 1;
    else if (field.status === 'skipped') unknown += 1;
  }
  return { known, unknown, requiredUnsupported };
}
