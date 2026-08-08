import { beforeEach, describe, expect, it } from 'vitest';
import { detectField } from '@/src/core/field-detector';
import { BASE_FIELD_DICTIONARY } from '@/src/core/field-dictionary';

function makeInput(attrs: Record<string, string>, tag: string = 'input'): HTMLInputElement {
  const el = document.createElement(tag) as HTMLInputElement;
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function labeledField(label: string): HTMLInputElement {
  const input = makeInput({ id: 'f' });
  const labelEl = document.createElement('label');
  labelEl.setAttribute('for', 'f');
  labelEl.textContent = label;
  document.body.appendChild(labelEl);
  document.body.appendChild(input);
  return input;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('detectField', () => {
  it('should work', async () => {
    const field = await detectField(labeledField('First Name'), BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('firstName');
    expect(field.confidence).toBe(100);
  });

  it('should work', async () => {
    const input = makeInput({ name: 'job_application[first_name]' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('firstName');
    expect(field.confidence).toBeGreaterThanOrEqual(85);
  });

  it('should work', async () => {
    const input = makeInput({ placeholder: 'Email address' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('email');
  });

  it('should work', async () => {
    const input = makeInput({ name: 'emergency_contact_phone' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.confidence).toBeLessThan(70);
  });

  it('should work', async () => {
    const input = makeInput({ type: 'file', name: 'resume' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('resume');
  });

  it('should work', async () => {
    const textarea = makeInput({ name: 'anything_else' }, 'textarea');
    const field = await detectField(textarea, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('question');
  });

  it('should work', async () => {
    const select = document.createElement('select');
    select.setAttribute('name', 'job_application[work_authorization]');
    const field = await detectField(select, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('workAuthorization');
  });

  it('should work', async () => {
    const input = makeInput({ type: 'checkbox', name: 'agree_to_terms' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.type).toBe('consent');
  });

  it('should work', async () => {
    const input = labeledField('Email *');
    const field = await detectField(input, BASE_FIELD_DICTIONARY);
    expect(field.required).toBe(true);
  });

  it('should work', async () => {
    const input = makeInput({ name: 'current_company' });
    const field = await detectField(input, BASE_FIELD_DICTIONARY, { 'current company': 'company' });
    expect(field.type).toBe('company');
    expect(field.confidence).toBe(100);
  });
});
