import type { AppConfig, DetectedField, FieldType, FillReport, Profile, ResumeFile, Templates } from '@/src/shared/types';
import { sessionLogger } from '@/src/core/session-logger';
import { EEO_OPTOUT_PATTERN, MIN_FILL_CONFIDENCE } from '@/src/shared/constants';
import { findResumeInput, withJitter } from '@/src/core/dom-scanner';
import { answerForQuestion } from '@/src/core/question-matcher';
import { normalizeText } from '@/src/core/field-detector';
import { clearDryRunHighlights, markDryRunHighlight, summarizeDryRun } from '@/src/core/dry-run';

type ResolvedValue =
  | { value: string; source: string }
  | { value: boolean; source: string }
  | { selectIndex: number; source: string }
  | { file: ResumeFile; source: string };

function profileValues(profile: Profile): Record<string, string> {
  return {
    notice_period: profile.noticePeriod,
    salary: profile.salary,
    work_authorization: profile.workAuthorization,
    availability: profile.noticePeriod,
  };
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
}

function setSelectValue(el: HTMLSelectElement, value: string): boolean {
  const options = Array.from(el.options);
  const choice = scoreSelectOptions(options, value);
  if (!choice) return false;
  el.selectedIndex = choice.index;
  return true;
}

export function scoreSelectOptions(
  options: HTMLOptionElement[],
  value: string,
): { index: number; score: number } | null {
  const normalizedValue = normalizeText(value);
  const valueTokens = new Set(normalizedValue.split(' ').filter((w) => w.length >= 2));
  let best: { index: number; score: number } | null = null;

  for (let i = 0; i < options.length; i++) {
    const option = options[i];
    if (!option) continue;
    const text = normalizeText(option.textContent ?? '');
    if (!text) continue;
    let score = 0;
    if (text === normalizedValue) {
      score = 100;
    } else {
      const tokens = new Set(text.split(' ').filter((w) => w.length >= 2));
      if (tokens.size === 0 || valueTokens.size === 0) continue;
      let inter = 0;
      for (const w of tokens) if (valueTokens.has(w)) inter += 1;
      score = Math.round((100 * inter) / Math.min(tokens.size, valueTokens.size));
    }
    if (!best || score > best.score) best = { index: i, score };
  }

  if (!best || best.score < 55) return null;
  return best;
}

function findOptOutOption(el: HTMLSelectElement): number | null {
  const options = Array.from(el.options);
  for (let i = 0; i < options.length; i++) {
    if (EEO_OPTOUT_PATTERN.test(options[i]?.textContent ?? '')) return i;
  }
  return null;
}

function resolveValue(
  field: DetectedField,
  profile: Profile,
  templates: Templates,
  config: AppConfig,
  resume: ResumeFile | null,
): ResolvedValue | null {
  const el = field.element;
  const type = field.type;
  const profileMap = profileValues(profile);

  const text = (value: string, source: string): ResolvedValue => ({ value, source });
  const skipEmpty = (value: string, source: string): ResolvedValue | null => (value ? text(value, source) : null);

  if (el instanceof HTMLInputElement && el.type === 'file') {
    if (type === 'resume' && resume) {
      const hint = `${field.label} ${el.getAttribute('name') ?? ''}`;
      if (/resume|cv|curriculum/i.test(hint)) return { file: resume, source: 'storage.resume' };
    }
    return null;
  }

  let resolved: ResolvedValue | null = null;

  if (el instanceof HTMLSelectElement) {
    if (type === 'eeo' || type === 'gender' || type === 'pronouns') {
      const index = findOptOutOption(el);
      if (index !== null) resolved = { selectIndex: index, source: 'eeo-opt-out' };
    } else {
      switch (type) {
        case 'workAuthorization':
          resolved = skipEmpty(profile.workAuthorization, 'profile.workAuthorization');
          break;
        case 'noticePeriod':
          resolved = skipEmpty(profile.noticePeriod, 'profile.noticePeriod');
          break;
        case 'salary':
          resolved = skipEmpty(profile.salary, 'profile.salary');
          break;
        case 'city':
          resolved = skipEmpty(profile.address, 'profile.address');
          break;
        case 'state':
          resolved = skipEmpty(profile.address, 'profile.address');
          break;
        case 'education':
          resolved = skipEmpty(profile.education[0]?.degree ?? '', 'profile.education');
          break;
      }
    }
  } else if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    if (type === 'consent' && field.required) resolved = { value: true, source: 'consent' };
  } else {
    switch (type) {
      case 'firstName':
        resolved = skipEmpty(profile.firstName, 'profile.firstName');
        break;
      case 'lastName':
        resolved = skipEmpty(profile.lastName, 'profile.lastName');
        break;
      case 'fullName': {
        const full = `${profile.firstName} ${profile.lastName}`.trim();
        resolved = skipEmpty(full, 'profile.fullName');
        break;
      }
      case 'email':
        resolved = skipEmpty(profile.email, 'profile.email');
        break;
      case 'phone':
        resolved = skipEmpty(profile.phone, 'profile.phone');
        break;
      case 'address':
        resolved = skipEmpty(profile.address, 'profile.address');
        break;
      case 'linkedin':
        resolved = skipEmpty(profile.linkedin, 'profile.linkedin');
        break;
      case 'github':
        resolved = skipEmpty(profile.github, 'profile.github');
        break;
      case 'portfolio':
        resolved = skipEmpty(profile.portfolio, 'profile.portfolio');
        break;
      case 'skills':
        resolved = skipEmpty(profile.skills.join(', '), 'profile.skills');
        break;
      case 'company':
        resolved = skipEmpty(profile.experience[0]?.company ?? '', 'profile.experience[0].company');
        break;
      case 'title':
        resolved = skipEmpty(profile.experience[0]?.title ?? '', 'profile.experience[0].title');
        break;
      case 'noticePeriod':
        resolved = skipEmpty(profile.noticePeriod, 'profile.noticePeriod');
        break;
      case 'salary':
        resolved = skipEmpty(profile.salary, 'profile.salary');
        break;
      case 'workAuthorization':
        resolved = skipEmpty(profile.workAuthorization, 'profile.workAuthorization');
        break;
      case 'coverLetter':
        resolved = skipEmpty(templates.cover_letter ?? '', 'templates.cover_letter');
        break;
      case 'question': {
        if (field.vaultAnswer) {
          resolved = text(field.vaultAnswer, 'vault');
        } else {
          const answer = answerForQuestion(field.label, config.questionRules, templates, profileMap);
          resolved = answer ? text(answer, 'template') : null;
        }
        break;
      }
    }
  }

  if (!resolved && field.vaultAnswer) {
    resolved = text(field.vaultAnswer, 'vault');
  }

  return resolved;
}


function fileListFrom(files: File[]): FileList {
  const list: Record<string, unknown> = { length: files.length, item: (i: number) => files[i] ?? null };
  for (let i = 0; i < files.length; i++) list[i] = files[i];
  return list as unknown as FileList;
}

function setResumeFile(el: HTMLInputElement, file: ResumeFile): boolean {
  const blob = new File([file.bytes], file.name, { type: file.mime });
  if (typeof DataTransfer !== 'undefined') {
    try {
      const dt = new DataTransfer();
      dt.items.add(blob);
      el.files = dt.files;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return (el.files?.length ?? 0) > 0;
    } catch {
      // fall through to the shim below
    }
  }
  const files = fileListFrom([blob]);
  Object.defineProperty(el, 'files', { configurable: true, get: () => files });
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return (el.files?.length ?? 0) > 0;
}

function applyValue(el: Element, resolved: ResolvedValue): boolean {
  if (el instanceof HTMLSelectElement) {
    if ('selectIndex' in resolved) {
      el.selectedIndex = resolved.selectIndex;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if ('value' in resolved && typeof resolved.value === 'string') {
      return setSelectValue(el, resolved.value);
    }
    return false;
  }
  if (el instanceof HTMLInputElement && el.type === 'file') {
    if (!('file' in resolved)) return false;
    return setResumeFile(el, resolved.file);
  }
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    let check = false;
    if ('value' in resolved) {
      if (typeof resolved.value === 'boolean') check = resolved.value;
      else if (typeof resolved.value === 'string') {
        const lower = resolved.value.trim().toLowerCase();
        check = lower === 'yes' || lower === 'true' || lower === '1' || lower === 'on';
      }
    }
    el.checked = check;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (!('value' in resolved)) return false;
    setNativeValue(el, typeof resolved.value === 'boolean' ? String(resolved.value) : resolved.value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}

function verifyValue(el: Element, resolved: ResolvedValue): boolean {
  if (el instanceof HTMLInputElement && el.type === 'file') {
    if (!('file' in resolved)) return false;
    const files = el.files;
    if (!files || files.length === 0) return false;
    const file = files[0];
    if (!file) return false;
    return file.name === resolved.file.name && file.size === resolved.file.bytes.byteLength;
  }
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    let expected = false;
    if ('value' in resolved) {
      if (typeof resolved.value === 'boolean') expected = resolved.value;
      else if (typeof resolved.value === 'string') {
        const lower = resolved.value.trim().toLowerCase();
        expected = lower === 'yes' || lower === 'true' || lower === '1' || lower === 'on';
      }
    }
    return el.checked === expected;
  }
  if (el instanceof HTMLSelectElement) {
    return 'selectIndex' in resolved ? el.selectedIndex === resolved.selectIndex : el.selectedIndex >= 0;
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (!('value' in resolved)) return false;
    const expected = String(resolved.value);
    if (el.value === expected) return true;
    
    // Fallback: compare ignoring non-alphanumeric characters (for formatted phone numbers, etc)
    const actualNorm = el.value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const expectedNorm = expected.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (actualNorm === expectedNorm && expectedNorm.length > 0) return true;

    return false;
  }
  return false;
}

function controlTypeOf(el: Element | null): string {
  if (!el || !(el instanceof HTMLElement)) return 'unknown';
  if (el instanceof HTMLSelectElement) return 'select';
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el instanceof HTMLInputElement) {
    const type = el.type || 'text';
    if (type === 'radio') return 'radio';
    if (type === 'checkbox') return 'checkbox';
    if (type === 'file') return 'file';
    if (type === 'submit' || type === 'button') return 'button';
    return `input:${type}`;
  }
  return el.tagName.toLowerCase();
}

function filledValueText(el: Element, resolved: ResolvedValue): string {
  if ('file' in resolved) return resolved.file.name;
  if ('selectIndex' in resolved) {
    return el instanceof HTMLSelectElement ? (el.options[el.selectedIndex]?.textContent ?? '') : '';
  }
  return typeof resolved.value === 'boolean' ? String(resolved.value) : resolved.value;
}
function isDomFieldFilled(el: Element): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      return el.checked;
    }
    return !!el.value && el.value.trim().length > 0;
  }
  if (el instanceof HTMLTextAreaElement) {
    return !!el.value && el.value.trim().length > 0;
  }
  if (el instanceof HTMLSelectElement) {
    return el.selectedIndex >= 0 && !!el.value && el.value.trim().length > 0;
  }
  return false;
}

function getDomFieldValue(el: Element): string {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      return String(el.checked);
    }
    return el.value;
  }
  if (el instanceof HTMLTextAreaElement) {
    return el.value;
  }
  if (el instanceof HTMLSelectElement) {
    return el.options[el.selectedIndex]?.textContent ?? el.value;
  }
  return '';
}

async function fillOne(
  field: DetectedField,
  config: AppConfig,
  profile: Profile,
  templates: Templates,
  resume: ResumeFile | null,
): Promise<DetectedField> {
  if (!field.fillable) {
    field.status = 'skipped';
    field.note = 'Not a fillable control';
    return field;
  }
  if (field.confidence < MIN_FILL_CONFIDENCE) {
    if (isDomFieldFilled(field.element)) {
      field.status = 'filled';
      field.filledValue = getDomFieldValue(field.element);
      field.note = `Pre-filled by page/browser (low confidence mapping ${field.confidence})`;
      return field;
    }
    field.status = 'skipped';
    field.note = `Low confidence (${field.confidence})`;
    if (config.dryRun) markDryRunHighlight(field.element, 'yellow');
    return field;
  }

  const resolved = resolveValue(field, profile, templates, config, resume);
  if (!resolved) {
    if (isDomFieldFilled(field.element)) {
      field.status = 'filled';
      field.filledValue = getDomFieldValue(field.element);
      field.note = 'Pre-filled by page/browser (no profile override)';
      return field;
    }
    field.status = 'skipped';
    field.note = 'No mapped value';
    if (config.dryRun) markDryRunHighlight(field.element, field.required ? 'red' : 'yellow');
    return field;
  }

  if (config.dryRun) {
    field.status = 'filled';
    field.note = `dry run: ${resolved.source}`;
    markDryRunHighlight(field.element, 'green');
    return field;
  }

  try {
    // Viewport Management: Scroll element into view before interacting to handle lazy loading
    try {
      field.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Small pause to let smooth scrolling and lazy-loaded DOM settle
      await new Promise((r) => setTimeout(r, 150));
    } catch (e) {
      console.warn('scrollIntoView failed:', e);
    }

    const jitter = withJitter(config.timing.fillDelayMs, config.timing.jitterMs);
    if (jitter > 0) await new Promise((r) => setTimeout(r, jitter));

    const applied = applyValue(field.element, resolved);
    if (!applied) {
      if (isDomFieldFilled(field.element)) {
         field.status = 'filled';
         field.filledValue = getDomFieldValue(field.element);
         field.note = 'Could not apply value, but already pre-filled';
         return field;
      }
      field.status = 'error';
      field.note = 'Could not apply value';
      return field;
    }

    if (!verifyValue(field.element, resolved)) {
      await new Promise((r) => setTimeout(r, 60));
      applyValue(field.element, resolved);
    }

    if (verifyValue(field.element, resolved)) {
      field.status = 'filled';
      field.filledValue = filledValueText(field.element, resolved);
      field.note = resolved.source;
    } else {
      if (isDomFieldFilled(field.element)) {
        field.status = 'filled';
        field.filledValue = getDomFieldValue(field.element);
        field.note = 'Verification failed, but field is populated (likely formatted differently)';
      } else {
        field.status = 'error';
        field.note = 'Verification failed';
      }
    }
  } catch (error) {
    field.status = 'error';
    field.note = `Fill error: ${String(error)}`;
  }
  return field;
}

export interface FillStepOptions {
  dryRun?: boolean;
  resume?: ResumeFile | null;
}

export async function fillStep(
  fields: DetectedField[],
  config: AppConfig,
  profile: Profile,
  templates: Templates,
  step: number,
  options?: FillStepOptions,
): Promise<FillReport> {
  const dryRun = options?.dryRun ?? false;
  const resume = options?.resume ?? null;
  const runConfig = dryRun && !config.dryRun ? { ...config, dryRun: true } : config;
  if (dryRun) clearDryRunHighlights();
  let filled = 0;
  let skipped = 0;
  let errors = 0;
  const details: FillReport['details'] = [];

  for (const field of fields) {
    const before = field.status;
    try {
      await fillOne(field, runConfig, profile, templates, resume);
    } catch (error) {
      field.status = 'error';
      field.note = `Fill error: ${String(error)}`;
    }
    if (field.status !== before && field.status === 'filled') filled += 1;
    else if (field.status === 'skipped') skipped += 1;
    else if (field.status === 'error') errors += 1;
    details.push({
      label: field.label,
      type: field.type,
      controlType: controlTypeOf(field.element),
      confidence: field.confidence,
      status: field.status,
      note: field.note,
    });

    void sessionLogger.logEvent({
      source: 'autofill',
      level: field.status === 'error' ? 'error' : field.status === 'skipped' ? 'warn' : 'info',
      event: 'FIELD_PROCESSED',
      data: {
        field: field.label || field.type,
        status: field.status,
        type: field.type,
        note: field.note,
      },
    });
  }

  return {
    step,
    total: fields.length,
    filled,
    skipped,
    errors,
    dryRun,
    dryRunSummary: dryRun ? summarizeDryRun(fields) : undefined,
    details,
  };
}

export function fieldLabel(field: DetectedField): string {
  return field.label;
}

function verifyResumeUpload(input: HTMLInputElement, resume: ResumeFile): boolean {
  const files = input.files;
  if (!files || files.length === 0) return false;
  const file = files[0];
  if (!file) return false;
  return file.name === resume.name && file.size === resume.bytes.byteLength;
}

export async function uploadResumeVerified(scope: Element | Document, resume: ResumeFile, attempts = 2): Promise<boolean> {
  const input = findResumeInput(scope);
  if (!input) return false;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ok = setResumeFile(input, resume);
    if (ok && verifyResumeUpload(input, resume)) return true;
    await new Promise((r) => setTimeout(r, 80));
  }
  return false;
}

export async function uploadResumeToScope(scope: Element | Document, resume: ResumeFile): Promise<boolean> {
  return uploadResumeVerified(scope, resume);
}

export function makeTypeOptions(): FieldType[] {
  return [
    'firstName',
    'lastName',
    'fullName',
    'email',
    'phone',
    'address',
    'city',
    'state',
    'zip',
    'linkedin',
    'github',
    'portfolio',
    'resume',
    'coverLetter',
    'skills',
    'company',
    'title',
    'education',
    'noticePeriod',
    'salary',
    'workAuthorization',
    'gender',
    'pronouns',
    'consent',
    'eeo',
    'question',
  ];
}
