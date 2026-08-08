import { describe, expect, it } from 'vitest';
import { applicationsToCsv, createId } from '@/src/core/tracker';
import type { ApplicationRecord } from '@/src/shared/types';

function record(overrides: Partial<ApplicationRecord>): ApplicationRecord {
  return {
    id: 'abc',
    company: 'Acme',
    role: 'Engineer',
    platform: 'linkedin',
    appliedAt: '2026-08-06T10:00:00.000Z',
    status: 'submitted',
    url: 'https://linkedin.com/jobs/view/1',
    notes: '',
    ...overrides,
  };
}

describe('createId', () => {
  it('returns unique ids', () => {
    const a = createId();
    const b = createId();
    expect(a).not.toBe(b);
  });
});

describe('applicationsToCsv', () => {
  it('emits a header row', () => {
    const csv = applicationsToCsv([]);
    expect(csv.split('\n')[0]).toBe(
      'Run,Run Date,Search Phrase,Company,Role,Platform,Type,Date,Status,Step,Skip Reason,Duration (s),Attempts,URL,Notes',
    );
  });

  it('escapes commas and quotes', () => {
    const r = record({ company: 'Acme, Inc', notes: 'said "hello"' });
    const csv = applicationsToCsv([r]);
    expect(csv).toContain('"Acme, Inc"');
    expect(csv).toContain('"said ""hello"""');
  });

  it('includes the extended tracker fields', () => {
    const r = record({
      applyType: 'easy-apply',
      step: 'review',
      skipReason: 'external-apply-unsupported',
      durationMs: 9000,
      attempts: 2,
    });
    const row = applicationsToCsv([r]).split('\n')[1];
    expect(row).toContain('easy-apply');
    expect(row).toContain('review');
    expect(row).toContain('external-apply-unsupported');
    expect(row).toContain('9');
    expect(row).toContain('2');
  });
});
