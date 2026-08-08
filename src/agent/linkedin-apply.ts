import { isVisible, waitForControl } from '@/src/core/dom-scanner';
import type { ApplyCandidate } from '@/src/shared/types';
import { isIntelligenceEngineEnabled } from '@/src/core/config';
import { detectIntent, INTENT_QUICK_START_FLOW } from './intelligenceBridge';
import { logger } from '@/src/intelligence/utils/logging';

export type ApplyDetection =
  | { kind: 'easy-apply'; button: HTMLElement | null; text: string; href?: string; confidence: number; candidates: ApplyCandidate[] }
  | { kind: 'external'; url: string; button: HTMLElement | null; text: string; confidence: number; candidates: ApplyCandidate[] }
  | { kind: 'none'; candidates: ApplyCandidate[]; reason: string };

const EASY_APPLY_BUTTON_SELECTORS = [
  'button.jobs-apply-button',
  'button.jobs-apply-button--top-card',
  'button[data-test-easy-apply-button]',
  'button[aria-label*="Easy Apply"]',
  '[data-test-easy-apply-button]',
];

const EXTERNAL_APPLY_SELECTORS = [
  'a.jobs-apply-button--external',
  'a[data-test-external-apply-button]',
  'a[aria-label*="Apply"]',
];

const EASY_APPLY_TEXT = /easy apply/i;
const APPLY_NOW_TEXT = /apply now/i;
const EXACT_APPLY_TEXT = /^apply$/i;
const EXTERNAL_LABEL_HINT = /external|company site|other site/i;

const JOB_ACTIONS_CONTAINERS = [
  '.job-details-actions',
  '.jobs-unified-top-card',
  '.jobs-details__main-content',
  '.jobs-search__job-details--container',
  '.job-view-layout',
  'main',
];

const MODAL_SELECTORS = ['.jobs-easy-apply-modal', '.jobs-easy-apply-content'];

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
}

function isExternalHref(href: string, base: URL): boolean {
  try {
    return new URL(href, base).hostname !== base.hostname;
  } catch {
    return false;
  }
}

function selectorHit(el: Element, selectors: string[]): boolean {
  return selectors.some((selector) => el.matches(selector));
}

function candidateOf(el: Element): ApplyCandidate {
  const ariaLabel = el.getAttribute('aria-label') ?? '';
  const title = el.getAttribute('title') ?? '';
  const href = el instanceof HTMLAnchorElement ? el.getAttribute('href') : null;
  const className = typeof el.className === 'string' ? el.className : el.getAttribute('class') ?? '';
  let disabled = false;
  if (el instanceof HTMLButtonElement) disabled = el.disabled;
  else if (el.getAttribute('aria-disabled') === 'true') disabled = true;
  return {
    tag: el.tagName.toLowerCase(),
    text: textOf(el),
    ariaLabel,
    title,
    href,
    className,
    visible: isVisible(el),
    disabled,
  };
}

function collectCandidates(doc: Document): ApplyCandidate[] {
  const els = doc.querySelectorAll('button, a[href], [role="button"]');
  return Array.from(els).map(candidateOf);
}

function candidateMatches(c: ApplyCandidate, regex: RegExp): boolean {
  return regex.test(c.text) || regex.test(c.ariaLabel) || regex.test(c.title);
}

function inJobDetailsContext(el: Element, doc: Document): boolean {
  const containers = JOB_ACTIONS_CONTAINERS.map((selector) => doc.querySelector(selector)).filter(
    (node): node is Element => !!node,
  );
  if (containers.length === 0) return true;
  return containers.some((container) => container.contains(el));
}

function resolveExternalHref(el: Element, base: URL): string | null {
  if (!(el instanceof HTMLAnchorElement)) return null;
  const href = el.getAttribute('href');
  if (!href || !isExternalHref(href, base)) return null;
  return new URL(href, base).href;
}

export function detectApplyMethod(doc: Document, url: URL): ApplyDetection {
  if (easyApplyOpen(doc)) {
    return { kind: 'easy-apply', button: null, text: '', confidence: 1, candidates: [] };
  }

  const candidates = collectCandidates(doc);
  const easy: Array<{ el: Element; confidence: number }> = [];
  const external: Array<{ el: Element; url: string; confidence: number }> = [];

  for (const el of Array.from(doc.querySelectorAll('button, a[href], [role="button"]'))) {
    const candidate = candidateOf(el);
    if (!candidate.visible || candidate.disabled) continue;

    const easySelectorHit = selectorHit(el, EASY_APPLY_BUTTON_SELECTORS);
    const externalSelectorHit = selectorHit(el, EXTERNAL_APPLY_SELECTORS);

    if (candidateMatches(candidate, EASY_APPLY_TEXT)) {
      easy.push({ el, confidence: easySelectorHit ? 1 : 0.9 });
      continue;
    }

    if (candidate.tag === 'a') {
      const externalUrl = resolveExternalHref(el, url);
      if (externalUrl && (externalSelectorHit || candidateMatches(candidate, /apply|external|company site/i))) {
        external.push({ el, url: externalUrl, confidence: externalSelectorHit ? 0.95 : 0.8 });
      }
      continue;
    }

    if (
      !EXTERNAL_LABEL_HINT.test(candidate.text) &&
      (candidateMatches(candidate, APPLY_NOW_TEXT) || EXACT_APPLY_TEXT.test(candidate.text.trim())) &&
      inJobDetailsContext(el, doc)
    ) {
      easy.push({ el, confidence: 0.7 });
    }
  }

  if (easy.length) {
    const best = easy.sort((a, b) => b.confidence - a.confidence)[0]!;
    const text = (textOf(best.el) || best.el.getAttribute('aria-label')) ?? '';
    return {
      kind: 'easy-apply',
      button: best.el as HTMLElement,
      text,
      confidence: best.confidence,
      candidates,
    };
  }

  if (external.length) {
    const best = external.sort((a, b) => b.confidence - a.confidence)[0]!;
    const text = (textOf(best.el) || best.el.getAttribute('aria-label')) ?? '';
    return {
      kind: 'external',
      url: best.url,
      button: best.el as HTMLElement,
      text,
      confidence: best.confidence,
      candidates,
    };
  }

  const visibleCount = candidates.filter((c) => c.visible).length;
  return {
    kind: 'none',
    candidates,
    reason: `no apply button matched (${candidates.length} candidates, ${visibleCount} visible)`,
  };
}

export function easyApplyOpen(doc: Document): boolean {
  for (const selector of MODAL_SELECTORS) {
    const el = doc.querySelector(selector);
    if (el && isVisible(el)) return true;
  }
  const dialog = doc.querySelector('div[role="dialog"]');
  if (dialog && isVisible(dialog) && /easy apply/i.test(textOf(dialog).slice(0, 400))) return true;
  return false;
}


export async function detectApplyMethodAsync(doc: Document, url: URL): Promise<ApplyDetection> {
  if (easyApplyOpen(doc)) {
    return { kind: 'easy-apply', button: null, text: '', confidence: 1, candidates: [] };
  }

  if (isIntelligenceEngineEnabled()) {
    const result = await detectIntent(doc, url, INTENT_QUICK_START_FLOW);

    if (!result.fallback && result.element) {
      const text = (textOf(result.element) || result.element.getAttribute('aria-label')) ?? '';
      logger.info(
        `Easy Apply detected via intelligence engine (${(result.confidence * 100).toFixed(0)}%)`,
      );
      return {
        kind: 'easy-apply',
        button: result.element,
        text,
        confidence: result.confidence,
        candidates: [],
      };
    }

    logger.info(
      `Intelligence engine produced no usable candidate (confidence=${(result.confidence * 100).toFixed(0)}%), using legacy selectors`,
    );
  }

  return detectApplyMethod(doc, url);
}

export async function clickEasyApplyAsync(doc: Document): Promise<boolean> {
  const base = doc.location?.href ? new URL(doc.location.href) : new URL('https://www.linkedin.com');
  const detection = await detectApplyMethodAsync(doc, base);
  if (detection.kind === 'easy-apply' && detection.button) {
    detection.button.click();
    return true;
  }
  const all = doc.querySelectorAll('button');
  for (const el of Array.from(all)) {
    if (!isVisible(el)) continue;
    if (/easy apply|apply now/i.test(textOf(el))) {
      (el as HTMLElement).click();
      return true;
    }
  }
  return false;
}

export function clickEasyApply(doc: Document): boolean {
  const base = doc.location?.href ? new URL(doc.location.href) : new URL('https://www.linkedin.com');
  const detection = detectApplyMethod(doc, base);
  if (detection.kind === 'easy-apply' && detection.button) {
    detection.button.click();
    return true;
  }
  const all = doc.querySelectorAll('button');
  for (const el of Array.from(all)) {
    if (!isVisible(el)) continue;
    if (/easy apply|apply now/i.test(textOf(el))) {
      (el as HTMLElement).click();
      return true;
    }
  }
  return false;
}

export async function openEasyApply(doc: Document): Promise<boolean> {
  if (easyApplyOpen(doc)) return true;
  if (!(await clickEasyApplyAsync(doc))) return false;
  const scope = await waitForControl(doc, MODAL_SELECTORS[0], 8000);
  return !!scope;
}

export function externalApplyUrl(doc: Document, url: URL): string | null {
  for (const selector of EXTERNAL_APPLY_SELECTORS) {
    const el = doc.querySelector(selector);
    if (!(el instanceof HTMLAnchorElement) || !isVisible(el)) continue;
    const href = el.getAttribute('href');
    if (href && isExternalHref(href, url)) return new URL(href, url).href;
  }
  return null;
}
