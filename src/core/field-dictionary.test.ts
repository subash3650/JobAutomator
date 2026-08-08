import { describe, expect, it } from 'vitest';
import { applyFieldOverrides, BASE_FIELD_DICTIONARY, mergeFieldDictionaries } from '@/src/core/field-dictionary';
import type { DictionaryEntry } from '@/src/shared/types';

describe('mergeFieldDictionaries', () => {
  it('unions adapter hints into the base dictionary', () => {
    const hints: DictionaryEntry[] = [{ type: 'email', aliases: ['work email'] }];
    const merged = mergeFieldDictionaries(BASE_FIELD_DICTIONARY, hints);
    const email = merged.find((e) => e.type === 'email');
    expect(email?.aliases).toContain('work email');
    expect(email?.aliases).toContain('email');
  });

  it('adds brand new types from hints', () => {
    const hints: DictionaryEntry[] = [{ type: 'city', aliases: ['locality'] }];
    const merged = mergeFieldDictionaries([], hints);
    expect(merged.find((e) => e.type === 'city')?.aliases).toContain('locality');
  });
});

describe('applyFieldOverrides', () => {
  it('adds an alias for each override', () => {
    const dict = applyFieldOverrides(BASE_FIELD_DICTIONARY, { 'current company': 'company' });
    const company = dict.find((e) => e.type === 'company');
    expect(company?.aliases).toContain('current company');
  });

  it('adds a new entry for an unregistered type mapping', () => {
    const dict = applyFieldOverrides([], { 'custom field': 'phone' });
    expect(dict.find((e) => e.type === 'phone')?.aliases).toContain('custom field');
  });
});
