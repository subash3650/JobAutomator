import type { AtsDetection, StepInfo } from '@/src/shared/types';
import type { AtsAdapter } from './types';

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? '';
}

export const universalAdapter: AtsAdapter = {
  id: 'universal',

  matches(): boolean {
    return true;
  },

  detect(): AtsDetection | null {
    return null;
  },

  formHints() {
    return {
      nextButtonSelectors: [
        'button[type="submit"]',
        'input[type="submit"]',
        'a[role="button"][href*="step"]',
      ],
    };
  },

  fieldHints() {
    return [
      { type: 'education', aliases: ['field of study', 'school name', 'degree', 'level of education'] },
      { type: 'consent', aliases: ['e-signature', 'electronic signature', 'i certify', 'i consent', 'i agree'] },
      { type: 'noticePeriod', aliases: ['notice period required', 'notice period in weeks'] },
      { type: 'salary', aliases: ['current compensation', 'salary expectations', 'desired salary'] },
    ];
  },

  currentStep(doc: Document): StepInfo | null {
    const form = doc.querySelector('form');
    if (!form) return null;
    const text = textOf(form).slice(0, 3000);
    if (/submit application/i.test(text)) return { index: 0, total: 0, label: 'Final step' };
    if (/review application|review your application/i.test(text)) return { index: 0, total: 0, label: 'Review' };
    return { index: 0, total: 0, label: 'Application form' };
  },
};
