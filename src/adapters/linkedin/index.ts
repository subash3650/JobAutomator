import type { AtsDetection, JobContext, PageType, StepInfo } from '@/src/shared/types';
import type { AtsAdapter } from '../types';

const JOB_TITLE_SELECTORS = [
  '.jobs-unified-top-card__job-title',
  '.job-details-jobs-unified-top-card__job-title',
  '.jobs-details__main-content h1',
  'main h1.jobs-unified-top-card__title',
];

const COMPANY_SELECTORS = [
  '.jobs-unified-top-card__company-name',
  '.job-details-jobs-unified-top-card__company-name',
  '.jobs-company__box .artdeco-entity-lockup__title',
  '.job-details-jobs-unified-top-card__primary-description-container a',
];

const LOCATION_SELECTORS = [
  '.jobs-unified-top-card__bullet',
  '.job-details-jobs-unified-top-card__bullet',
  '.jobs-unified-top-card__tertiary-description-container span',
];

const DESCRIPTION_SELECTORS = [
  '.jobs-description__content',
  '#job-details',
  '.jobs-box__html-content',
  '.job-details-jobs-unified-top-card__content--sticky .jobs-description__content',
];

const EASY_APPLY_BUTTON_SELECTORS = [
  'button.jobs-apply-button',
  'button.jobs-apply-button--top-card',
  'button[data-test-easy-apply-button]',
  'button[aria-label*="Easy Apply"]',
];

const EASY_APPLY_MODAL_SELECTORS = [
  '.jobs-easy-apply-modal',
  '.jobs-easy-apply-content',
  'div[role="dialog"] form.jobs-easy-apply-form',
];

const MAX_DESCRIPTION_LENGTH = 20000;

function queryFirst(doc: Document, selectors: string[]): Element | null {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    if (el) return el;
  }
  return null;
}

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? '';
}

function isEasyApplyButton(el: Element): boolean {
  const text = textOf(el);
  return /easy apply/i.test(text) || /apply now/i.test(text);
}

function extractJob(doc: Document, url: URL): JobContext | null {
  const titleEl = queryFirst(doc, JOB_TITLE_SELECTORS);
  const title = textOf(titleEl);
  if (!title) return null;
  const company = textOf(queryFirst(doc, COMPANY_SELECTORS));
  const location = textOf(queryFirst(doc, LOCATION_SELECTORS));
  const descriptionEl = queryFirst(doc, DESCRIPTION_SELECTORS);
  const description = textOf(descriptionEl).slice(0, MAX_DESCRIPTION_LENGTH);
  return { title, company, location, url: url.href, description };
}

function easyApplyOpen(doc: Document): boolean {
  if (queryFirst(doc, EASY_APPLY_MODAL_SELECTORS)) return true;
  const dialog = doc.querySelector('div[role="dialog"]');
  if (dialog && /easy apply/i.test(textOf(dialog).slice(0, 400))) return true;
  return false;
}

function hasApplyButton(doc: Document): boolean {
  for (const selector of EASY_APPLY_BUTTON_SELECTORS) {
    const el = doc.querySelector(selector);
    if (el && isEasyApplyButton(el)) return true;
  }
  const all = doc.querySelectorAll('button');
  for (let i = 0; i < all.length; i++) {
    const btn = all[i];
    if (btn && isEasyApplyButton(btn) && btn.offsetParent !== null) return true;
  }
  return false;
}

export const linkedinAdapter: AtsAdapter = {
  id: 'linkedin',

  matches(url: URL): boolean {
    const host = url.hostname.toLowerCase();
    return host === 'linkedin.com' || host.endsWith('.linkedin.com');
  },

  detect(doc: Document, url: URL): AtsDetection | null {
    if (!this.matches(url)) return null;
    if (!/\/jobs/.test(url.pathname)) {
      return { platform: 'linkedin', pageType: 'unknown', job: null, easyApplyOpen: false };
    }

    const job = extractJob(doc, url);
    const easyApply = easyApplyOpen(doc);

    let pageType: PageType;
    if (easyApply) pageType = 'easy-apply';
    else if (job) pageType = 'job';
    else if (/\/jobs\/search|\/jobs\/collections|\/jobs/.test(url.pathname)) pageType = 'search';
    else pageType = 'unknown';

    return { platform: 'linkedin', pageType, job, easyApplyOpen: easyApply };
  },

  formHints() {
    return {
      containerSelector: '.jobs-easy-apply-modal',
      applyLinkSelectors: EASY_APPLY_BUTTON_SELECTORS,
      skipButtonSelectors: [
        'button[aria-label="Save"]',
        'button[aria-label="Save this job"]',
        'button[aria-label="Back"]',
        'button[aria-label="Close"]',
      ],
      nextButtonSelectors: [
        'button[aria-label*="Continue to next step"]',
        'button[aria-label*="Review your application"]',
      ],
      submitButtonSelectors: ['button[aria-label*="Submit application"]'],
    };
  },

  fieldHints() {
    return [
      { type: 'education', aliases: ['field of study', 'highest level of education completed', 'school name', 'degree'] },
      { type: 'consent', aliases: ['e-signature', 'electronic signature', 'i certify', 'i consent'] },
      { type: 'city', aliases: ['city, state'] },
    ];
  },

  currentStep(doc: Document): StepInfo | null {
    const modal = queryFirst(doc, EASY_APPLY_MODAL_SELECTORS) ?? doc.querySelector('div[role="dialog"]');
    if (!modal) return null;
    const text = textOf(modal).slice(0, 2000);
    const match = /step\s+(\d+)\s+of\s+(\d+)/i.exec(text);
    if (match) {
      const index = Number(match[1]);
      const total = Number(match[2]);
      return { index, total, label: `Step ${index} of ${total}` };
    }
    const footer = modal.querySelector('.jobs-easy-apply-modal__footer') ?? modal;
    const footerText = textOf(footer);
    if (/submit application/i.test(footerText)) return { index: 0, total: 0, label: 'Review / Submit' };
    if (/review your application/i.test(footerText)) return { index: 0, total: 0, label: 'Pre-review' };
    if (/continue to next step/i.test(footerText)) return { index: 0, total: 0, label: 'Filling' };
    return { index: 0, total: 0, label: 'Easy Apply' };
  },
};
