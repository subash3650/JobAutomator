import { describe, expect, it } from 'vitest';
import { matchTemplateKey, renderTemplate } from '@/src/core/question-matcher';
import { DEFAULT_CONFIG, DEFAULT_TEMPLATES } from '@/src/shared/constants';

describe('matchTemplateKey', () => {
  it('matches a why-question to why_company', () => {
    expect(matchTemplateKey('Why do you want to work here?', DEFAULT_CONFIG.questionRules)).toBe('why_company');
  });

  it('matches tell-me-about-yourself', () => {
    expect(matchTemplateKey('Tell us about yourself', DEFAULT_CONFIG.questionRules)).toBe('about_me');
  });

  it('matches strength and weakness', () => {
    expect(matchTemplateKey('What is your greatest strength?', DEFAULT_CONFIG.questionRules)).toBe('strengths');
    expect(matchTemplateKey('Describe a weakness', DEFAULT_CONFIG.questionRules)).toBe('weaknesses');
  });

  it('matches salary and notice period', () => {
    expect(matchTemplateKey('Salary expectations?', DEFAULT_CONFIG.questionRules)).toBe('salary');
    expect(matchTemplateKey('How much notice period do you have?', DEFAULT_CONFIG.questionRules)).toBe('notice_period');
  });

  it('returns null for unmatched questions', () => {
    expect(matchTemplateKey('What color is your favorite car?', DEFAULT_CONFIG.questionRules)).toBeNull();
  });
});

describe('renderTemplate', () => {
  it('substitutes placeholders from the profile', () => {
    const rendered = renderTemplate(DEFAULT_TEMPLATES.notice_period ?? '', { notice_period: '2 weeks' });
    expect(rendered).toBe('My notice period is 2 weeks.');
  });

  it('leaves unknown placeholders untouched', () => {
    expect(renderTemplate('Value: {{missing}}', {})).toBe('Value: {{missing}}');
  });
});
