export function isVisible(el: Element): boolean {
  if (el instanceof HTMLElement) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  }
  if (el instanceof HTMLInputElement && el.type === 'hidden') return false;
  const html = document.documentElement;
  const docHeight = html.getBoundingClientRect().height;
  if (docHeight === 0) return true;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

const SKIP_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image']);

export function findScope(doc: Document, containerSelector?: string): Element | Document {
  if (containerSelector) {
    const container = doc.querySelector(containerSelector);
    if (container) return container;
  }
  const dialog = doc.querySelector('div[role="dialog"]');
  if (dialog) return dialog;
  const form = doc.querySelector('form');
  if (form) return form;
  return doc;
}

export function scanControls(scope: Element | Document): Element[] {
  const controls = scope.querySelectorAll('input, select, textarea');
  const found: Element[] = [];
  for (const el of Array.from(controls)) {
    if (el instanceof HTMLInputElement && SKIP_INPUT_TYPES.has(el.type)) continue;
    if (!isVisible(el)) continue;
    found.push(el);
  }
  return found;
}

export function hasFormControls(scope: Element | Document): boolean {
  return scanControls(scope).length > 0;
}

export function waitForMutation(node: Node, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      observer.disconnect();
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    const observer = new MutationObserver(finish);
    observer.observe(node, { childList: true, subtree: true, attributes: true });
  });
}

export function waitForControl(doc: Document, containerSelector: string | undefined, timeoutMs: number): Promise<Element | Document | null> {
  return new Promise((resolve) => {
    let observer: MutationObserver | null = null;
    let done = false;
    const finish = (value: Element | Document | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      observer?.disconnect();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const check = (): void => {
      if (done) return;
      const scope = findScope(doc, containerSelector);
      if (hasFormControls(scope)) finish(scope instanceof Document ? doc : scope);
    };
    check();
    if (done) return;
    observer = new MutationObserver(() => check());
    observer.observe(doc, { childList: true, subtree: true });
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function findResumeInput(scope: Element | Document): HTMLInputElement | null {
  const inputs = scope.querySelectorAll('input[type="file"]');
  for (const el of Array.from(inputs)) {
    if (!(el instanceof HTMLInputElement)) continue;
    const hint = `${el.getAttribute('name') ?? ''} ${el.getAttribute('id') ?? ''} ${el.getAttribute('data-label') ?? ''}`;
    if (/resume|cv|curriculum vitae/i.test(hint)) return el;
  }
  return null;
}

export function withJitter(baseMs: number, jitterMs: number): number {
  if (jitterMs <= 0) return baseMs;
  return baseMs + Math.round(Math.random() * jitterMs);
}

export function fieldFingerprint(controls: Element[]): string {
  return controls
    .map((el) => {
      const id = el.getAttribute('id') ?? '';
      const name = el.getAttribute('name') ?? '';
      const label = el.getAttribute('aria-label') ?? '';
      const cls = el instanceof HTMLInputElement ? el.type : el.tagName;
      return `${cls}|${id}|${name}|${label}`;
    })
    .sort()
    .join(';');
}

export interface ScoredButton {
  element: HTMLElement;
  score: number;
  kind: 'next' | 'review' | 'submit';
}

const PRIMARY_SUBMIT_TEXTS = ['submit application', 'submit', 'apply', 'finish', 'complete application'];
const PRIMARY_REVIEW_TEXTS = ['review', 'review application', 'review your application'];
const PRIMARY_NEXT_TEXTS = ['next', 'continue', 'continue application', 'next step', 'save and continue', 'save & continue'];

const SECONDARY_TEXTS = ['back', 'cancel', 'dismiss', 'previous', 'close', 'no thanks', 'not now', 'skip', 'maybe later'];

export function findPrimaryActionButton(scope: Element | Document): ScoredButton | null {
  const elements = Array.from(scope.querySelectorAll('button, input[type="button"], input[type="submit"], a[role="button"]'));
  
  const candidates: ScoredButton[] = [];
  
  for (const el of elements) {
    if (!(el instanceof HTMLElement)) continue;
    if (!isVisible(el)) continue;
    
    // Remove disabled
    if (el instanceof HTMLButtonElement && el.disabled) continue;
    if (el.getAttribute('aria-disabled') === 'true') continue;
    
    const text = el.textContent?.trim().toLowerCase() ?? '';
    const ariaLabel = el.getAttribute('aria-label')?.trim().toLowerCase() ?? '';
    const title = el.getAttribute('title')?.trim().toLowerCase() ?? '';
    const className = el.className?.toLowerCase() ?? '';
    
    // Remove secondary buttons
    const isSecondaryText = SECONDARY_TEXTS.some(sec => text.includes(sec) || ariaLabel.includes(sec) || title.includes(sec));
    if (isSecondaryText) continue;
    
    let kind: 'next' | 'review' | 'submit' | null = null;
    let textScore = 0;
    
    if (PRIMARY_SUBMIT_TEXTS.some(p => text === p || ariaLabel === p || title === p)) {
      kind = 'submit';
      textScore = 100;
    } else if (PRIMARY_SUBMIT_TEXTS.some(p => text.includes(p) || ariaLabel.includes(p) || title.includes(p))) {
      kind = 'submit';
      textScore = 80;
    } else if (PRIMARY_REVIEW_TEXTS.some(p => text === p || ariaLabel === p || title === p)) {
      kind = 'review';
      textScore = 95;
    } else if (PRIMARY_REVIEW_TEXTS.some(p => text.includes(p) || ariaLabel.includes(p) || title.includes(p))) {
      kind = 'review';
      textScore = 75;
    } else if (PRIMARY_NEXT_TEXTS.some(p => text === p || ariaLabel === p || title === p)) {
      kind = 'next';
      textScore = 90;
    } else if (PRIMARY_NEXT_TEXTS.some(p => text.includes(p) || ariaLabel.includes(p) || title.includes(p))) {
      kind = 'next';
      textScore = 70;
    }
    
    if (!kind) continue;
    
    let score = textScore;
    
    // Score based on button styling / class names indicating primary status
    if (className.includes('primary') || className.includes('action') || className.includes('submit')) {
      score += 20;
    }
    
    // Score based on HTML submit type
    if (el instanceof HTMLButtonElement && el.type === 'submit') {
      score += 15;
    }
    if (el.getAttribute('type') === 'submit') {
      score += 15;
    }
    
    // Score based on footer/location (near the bottom of the container)
    const parentFooter = el.closest('footer') || el.closest('[class*="footer"]') || el.closest('[class*="actions"]');
    if (parentFooter) {
      score += 10;
    }
    
    candidates.push({ element: el, score, kind });
  }
  
  if (candidates.length === 0) return null;
  
  // Sort descending by score
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ?? null;
}
