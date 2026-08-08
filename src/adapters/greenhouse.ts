import type { AtsDetection, JobContext, StepInfo } from '@/src/shared/types';
import type { AtsAdapter } from './types';

const FORM_SELECTOR = 'form#application_form';

const TITLE_SELECTORS = ['.app-title', '.job__title', 'h1'];
const DESCRIPTION_SELECTORS = ['.job__description', '#job-description', '.job-description', '#content .job__description'];

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? '';
}

function extractJob(doc: Document, url: URL): JobContext | null {
  let title = '';
  for (const selector of TITLE_SELECTORS) {
    const el = doc.querySelector(selector);
    if (el && el.textContent?.trim()) {
      title = el.textContent.trim();
      break;
    }
  }
  if (!title) return null;
  const company =
    textOf(doc.querySelector('.company__name')) ||
    textOf(doc.querySelector('.logo')) ||
    url.hostname.replace('boards.greenhouse.io', '').replace(/\./g, ' ').trim() ||
    url.hostname;
  const descriptionEl = doc.querySelector(DESCRIPTION_SELECTORS.join(','));
  const description = textOf(descriptionEl).slice(0, 20000);
  return { title, company, location: '', url: url.href, description };
}

export const greenhouseAdapter: AtsAdapter = {
  id: 'greenhouse',

  matches(url: URL): boolean {
    const host = url.hostname.toLowerCase();
    return host === 'boards.greenhouse.io' || host.endsWith('.greenhouse.io');
  },

  detect(doc: Document, url: URL): AtsDetection | null {
    if (!this.matches(url)) return null;
    const form = doc.querySelector(FORM_SELECTOR);
    if (form) {
      return {
        platform: 'greenhouse',
        pageType: 'apply-form',
        job: null,
        easyApplyOpen: false,
      };
    }
    const job = extractJob(doc, url);
    if (job) {
      return {
        platform: 'greenhouse',
        pageType: 'job',
        job,
        easyApplyOpen: false,
      };
    }
    return { platform: 'greenhouse', pageType: 'unknown', job: null, easyApplyOpen: false };
  },

  formHints() {
    return {
      containerSelector: FORM_SELECTOR,
      applyLinkSelectors: ['a[href*="gh_jid"]', 'a[data-apply]', 'a[href*="/apply"]'],
      skipButtonSelectors: ['button[type="button"].js-continue[value="Back"]', '.js-back'],
    };
  },

  fieldHints() {
    return [
      { type: 'education', aliases: ['highest level of education', 'field of study', 'school name'] },
      { type: 'noticePeriod', aliases: ['notice period required', 'notice period in weeks'] },
      { type: 'salary', aliases: ['current compensation', 'annual base salary', 'salary expectations'] },
      { type: 'consent', aliases: ['i agree to', 'terms of service', 'privacy policy'] },
    ];
  },

  currentStep(doc: Document): StepInfo | null {
    const form = doc.querySelector(FORM_SELECTOR);
    if (!form) return null;
    const text = textOf(form).slice(0, 3000);
    if (/submit application/i.test(text)) return { index: 0, total: 0, label: 'Final step' };
    if (/review application|review your application/i.test(text)) return { index: 0, total: 0, label: 'Review' };
    const heading = form.querySelector('h2, h3, legend, .section-header')?.textContent?.trim();
    if (heading) return { index: 0, total: 0, label: heading.slice(0, 60) };
    return { index: 0, total: 0, label: 'Application form' };
  },
};
