import type { AppConfig, Templates } from '@/src/shared/types';
import { normalizeText } from '@/src/core/field-detector';

export function matchTemplateKey(label: string, rules: AppConfig['questionRules']): string | null {
  const normalized = normalizeText(label);
  if (!normalized) return null;
  for (const rule of rules) {
    for (const keyword of rule.keywords) {
      if (normalized.includes(normalizeText(keyword))) {
        return rule.template;
      }
    }
  }
  return null;
}

export function renderTemplate(template: string, profile: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => {
    const value = profile[key];
    return value ? String(value) : match;
  });
}

export function answerForQuestion(
  label: string,
  rules: AppConfig['questionRules'],
  templates: Templates,
  profile: Record<string, string>,
): string | null {
  const key = matchTemplateKey(label, rules);
  if (!key) return null;
  const template = templates[key];
  if (!template) return null;
  return renderTemplate(template, profile);
}
