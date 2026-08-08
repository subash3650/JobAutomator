import { describe, expect, it } from 'vitest';
import { fillStep, scoreSelectOptions, uploadResumeToScope } from '@/src/core/field-mapper';
import { detectField } from '@/src/core/field-detector';
import { BASE_FIELD_DICTIONARY } from '@/src/core/field-dictionary';
import { DEFAULT_CONFIG, DEFAULT_PROFILE, DEFAULT_TEMPLATES } from '@/src/shared/constants';
import type { DetectedField, Profile, ResumeFile } from '@/src/shared/types';

function control(tag: string, attrs: Record<string, string>, options?: string[]): HTMLElement {
  const el = document.createElement(tag) as HTMLElement;
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (tag === 'select' && options) {
    for (const text of options) {
      const option = document.createElement('option');
      option.textContent = text;
      el.appendChild(option);
    }
  }
  return el;
}

async function toField(el: Element, labelHint?: string): Promise<DetectedField> {
  const field = await detectField(el, BASE_FIELD_DICTIONARY);
  if (labelHint) field.label = labelHint;
  return field;
}

const fastConfig = {
  ...DEFAULT_CONFIG,
  timing: { fillDelayMs: 0, nextStepDelayMs: 0, jitterMs: 0 },
};

const profile: Profile = {
  ...DEFAULT_PROFILE,
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phone: '555-0100',
  linkedin: 'https://linkedin.com/in/jane',
  workAuthorization: 'Authorized to work in the US without sponsorship',
};

function makeResume(): ResumeFile {
  return { name: 'resume.pdf', mime: 'application/pdf', bytes: new Uint8Array([1, 2, 3]).buffer };
}

describe('scoreSelectOptions', () => {
  it('should work', async () => {
    const el = control('select', { name: 'work_authorization' }, [
      'US Citizen',
      'Permanent Resident',
      'I am authorized to work in the United States without sponsorship',
    ]);
    const choice = scoreSelectOptions(Array.from((el as HTMLSelectElement).options), profile.workAuthorization);
    expect(choice).not.toBeNull();
    expect(choice?.index).toBe(2);
  });
});

describe('fillStep', () => {
  it('fills mapped fields and verifies values', async () => {
    document.body.innerHTML = '';
    const firstName = control('input', { name: 'first_name' });
    const email = control('input', { name: 'email', type: 'email' });
    const phone = control('input', { name: 'phone' });
    const linkedin = control('input', { name: 'linkedin_url' });
    document.body.append(firstName, email, phone, linkedin);

    const fields = [
      await toField(firstName),
      await toField(email),
      await toField(phone),
      await toField(linkedin),
    ];
    const report = await fillStep(fields, fastConfig, profile, DEFAULT_TEMPLATES, 1);

    expect((firstName as HTMLInputElement).value).toBe('Jane');
    expect((email as HTMLInputElement).value).toBe('jane@example.com');
    expect((phone as HTMLInputElement).value).toBe('555-0100');
    expect((linkedin as HTMLInputElement).value).toBe('https://linkedin.com/in/jane');
    expect(report.filled).toBe(4);
    expect(report.errors).toBe(0);
  });

  it('fills fullName from first and last name', async () => {
    document.body.innerHTML = '';
    const full = control('input', { name: 'full_name' });
    document.body.appendChild(full);
    const fields = [await toField(full)];
    await fillStep(fields, fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect((full as HTMLInputElement).value).toBe('Jane Doe');
  });

  it('skips low-confidence fields', async () => {
    document.body.innerHTML = '';
    const weird = control('input', { name: 'emergency_contact_phone' });
    document.body.appendChild(weird);
    const fields = [await toField(weird)];
    const report = await fillStep(fields, fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect(report.skipped).toBe(1);
    expect(report.filled).toBe(0);
  });

  it('answers questions from templates', async () => {
    document.body.innerHTML = '';
    const textarea = control('textarea', { name: 'why_do_you_want_to_work_here' });
    document.body.appendChild(textarea);
    const field = await toField(textarea, 'Why do you want to work here?');
    await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect((textarea as HTMLTextAreaElement).value).toContain('I am excited about this role');
  });

  it('checks required consent checkboxes', async () => {
    document.body.innerHTML = '';
    const box = control('input', { name: 'consent', type: 'checkbox' });
    box.setAttribute('required', '');
    document.body.appendChild(box);
    const field = await toField(box);
    await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect((box as HTMLInputElement).checked).toBe(true);
  });

  it('selects an EEO opt-out option', async () => {
    document.body.innerHTML = '';
    const select = control('select', { name: 'gender' }, ['Male', 'Female', 'Prefer not to say']);
    document.body.appendChild(select);
    const field = await toField(select);
    await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect((select as HTMLSelectElement).selectedIndex).toBe(2);
  });

  it('uploads resume file when a resume field is present', async () => {
    document.body.innerHTML = '';
    const input = control('input', { name: 'resume', type: 'file' }) as HTMLInputElement;
    document.body.appendChild(input);
    const field = await toField(input);
    const report = await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1, { resume: makeResume() });
    expect(report.filled).toBe(1);
    expect(input.files?.length).toBe(1);
    expect(input.files?.[0]?.name).toBe('resume.pdf');
  });

  it('skips a resume field when no resume is provided', async () => {
    document.body.innerHTML = '';
    const input = control('input', { name: 'resume', type: 'file' }) as HTMLInputElement;
    document.body.appendChild(input);
    const field = await toField(input);
    const report = await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1);
    expect(report.skipped).toBe(1);
    expect(input.files?.length ?? 0).toBe(0);
  });

  it('dry run marks fields filled without typing', async () => {
    document.body.innerHTML = '';
    const email = control('input', { name: 'email', type: 'email' });
    document.body.appendChild(email);
    const field = await toField(email);
    const report = await fillStep([field], fastConfig, profile, DEFAULT_TEMPLATES, 1, { dryRun: true });
    expect((email as HTMLInputElement).value).toBe('');
    expect(report.dryRun).toBe(true);
    expect(report.dryRunSummary?.known).toBe(1);
    expect(report.filled).toBe(1);
  });
});

describe('uploadResumeToScope', () => {
  it('finds and fills the resume input', async () => {
    document.body.innerHTML = '';
    const input = control('input', { name: 'resume', type: 'file' }) as HTMLInputElement;
    document.body.appendChild(input);
    const ok = await uploadResumeToScope(document, makeResume());
    expect(ok).toBe(true);
    expect(input.files?.length).toBe(1);
  });

  it('returns false when no resume input exists', async () => {
    document.body.innerHTML = '<input name="email">';
    expect(await uploadResumeToScope(document, makeResume())).toBe(false);
  });

  it('returns false when the uploaded file does not verify', async () => {
    document.body.innerHTML = '';
    const input = control('input', { name: 'resume', type: 'file' }) as HTMLInputElement;
    document.body.appendChild(input);
    const fake = { length: 1, item: () => ({ name: 'wrong.pdf', size: 0 }) } as unknown as FileList;
    Object.defineProperty(input, 'files', { configurable: true, get: () => fake, set: () => {} });
    expect(await uploadResumeToScope(document, makeResume())).toBe(false);
  });
});
