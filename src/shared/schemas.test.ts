import { describe, expect, it } from 'vitest';
import { agentConfigSchema, configSchema, profileSchema, templatesSchema } from '@/src/shared/schemas';
import { DEFAULT_AGENT_CONFIG, DEFAULT_CONFIG, DEFAULT_PROFILE, DEFAULT_TEMPLATES } from '@/src/shared/constants';

describe('profileSchema', () => {
  it('accepts a full valid profile', () => {
    const result = profileSchema.parse(DEFAULT_PROFILE);
    expect(result.firstName).toBe('');
    expect(result.skills).toEqual([]);
  });

  it('rejects an invalid email', () => {
    const bad = { ...DEFAULT_PROFILE, email: 'not-an-email' };
    expect(() => profileSchema.parse(bad)).toThrow();
  });

  it('accepts a valid email', () => {
    const ok = { ...DEFAULT_PROFILE, email: 'me@example.com' };
    expect(() => profileSchema.parse(ok)).not.toThrow();
  });

  it('defaults missing arrays', () => {
    const partial = { ...DEFAULT_PROFILE } as Record<string, unknown>;
    delete partial.skills;
    const result = profileSchema.parse(partial);
    expect(result.skills).toEqual([]);
  });
});

describe('templatesSchema', () => {
  it('accepts key/value strings', () => {
    const result = templatesSchema.parse({ why_company: 'Because.' });
    expect(result.why_company).toBe('Because.');
  });

  it('rejects non-string values', () => {
    expect(() => templatesSchema.parse({ why_company: 42 })).toThrow();
  });
});

describe('configSchema', () => {
  it('fills defaults from an empty object', () => {
    const result = configSchema.parse({});
    expect(result.autoSubmit).toBe(false);
    expect(result.pauseBeforeSubmit).toBe(true);
    expect(result.timing.fillDelayMs).toBe(120);
    expect(result.enabledPlatforms).toEqual(['linkedin']);
  });

  it('accepts the default config', () => {
    expect(() => configSchema.parse(DEFAULT_CONFIG)).not.toThrow();
  });

  it('rejects an unknown platform', () => {
    const bad = { ...DEFAULT_CONFIG, enabledPlatforms: ['monster'] };
    expect(() => configSchema.parse(bad)).toThrow();
  });
});

describe('agentConfigSchema', () => {
  it('fills defaults from an empty object', () => {
    const result = agentConfigSchema.parse({});
    expect(result.behavior.autoSubmitEasyApply).toBe(false);
    expect(result.behavior.autoSubmitExternalApply).toBe(false);
    expect(result.behavior.pauseAtReview).toBe(true);
    expect(result.behavior.enableEasyApply).toBe(true);
    expect(result.behavior.enableExternalApply).toBe(true);
    expect(result.behavior.enableLinkedIn).toBe(true);
    expect(result.behavior.enableUniversal).toBe(true);
    expect(result.behavior.retryPolicy.maxAttempts).toBe(3);
    expect(result.search.maxJobsToCollect).toBe(20);
    expect(result.decisions.maxApplications).toBe(5);
  });

  it('accepts the default agent config', () => {
    expect(() => agentConfigSchema.parse(DEFAULT_AGENT_CONFIG)).not.toThrow();
  });

  it('rejects an unknown remote filter', () => {
    const bad = { ...DEFAULT_AGENT_CONFIG, search: { ...DEFAULT_AGENT_CONFIG.search, remote: ['mars'] } };
    expect(() => agentConfigSchema.parse(bad)).toThrow();
  });
});

it('default templates include the core keys', () => {
  for (const key of ['why_company', 'about_me', 'strengths', 'weaknesses', 'salary', 'notice_period', 'availability', 'work_authorization']) {
    expect(DEFAULT_TEMPLATES[key]).toBeTruthy();
  }
});
