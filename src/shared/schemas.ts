import { z } from 'zod';

export const PLATFORM_IDS = ['linkedin', 'greenhouse', 'lever', 'ashby', 'workday', 'universal'] as const;

export const SKIP_REASONS = [
  'already-applied',
  'no-apply-button',
  'easy-apply-missing',
  'external-apply-unsupported',
  'application-closed',
  'minimum-experience-not-met',
  'manual-verification-required',
  'navigation-failed',
  'platform-disabled',
  'apply-type-disabled',
  'unknown-error',
] as const;

export const experienceSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string().optional().default(''),
  startDate: z.string(),
  endDate: z.string().optional().default(''),
  current: z.boolean().optional().default(false),
  description: z.string(),
});

export const educationSchema = z.object({
  school: z.string(),
  degree: z.string(),
  field: z.string(),
  startDate: z.string(),
  endDate: z.string(),
});

export const profileSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z
    .union([z.literal(''), z.string().email('Email must be valid')])
    .default(''),
  phone: z.string(),
  address: z.string(),
  linkedin: z.string(),
  github: z.string(),
  portfolio: z.string(),
  skills: z.array(z.string()).default([]),
  experience: z.array(experienceSchema).default([]),
  education: z.array(educationSchema).default([]),
  noticePeriod: z.string(),
  salary: z.string(),
  workAuthorization: z.string(),
});

export const templatesSchema = z.record(z.string(), z.string());

export const questionRuleSchema = z.object({
  keywords: z.array(z.string()).min(1),
  template: z.string(),
});

export const configSchema = z.object({
  autoSubmit: z.boolean().default(false),
  pauseBeforeSubmit: z.boolean().default(true),
  dryRun: z.boolean().default(false),
  verificationMode: z.boolean().default(true),
  timing: z
    .object({
      fillDelayMs: z.number().int().min(0).default(120),
      nextStepDelayMs: z.number().int().min(0).default(400),
      jitterMs: z.number().int().min(0).default(150),
    })
    .default({}),
  enabledPlatforms: z.array(z.enum(PLATFORM_IDS)).default(['linkedin']),
  questionRules: z.array(questionRuleSchema).default([]),
});

export const resumeMetaSchema = z.object({
  fileName: z.string(),
  size: z.number().int().nonnegative(),
  mime: z.string(),
  updatedAt: z.number().int().nonnegative(),
});

export const applicationRecordSchema = z.object({
  id: z.string(),
  company: z.string(),
  role: z.string(),
  platform: z.enum(PLATFORM_IDS),
  appliedAt: z.string(),
  status: z.enum(['pending', 'submitted', 'error', 'skipped']),
  url: z.string(),
  notes: z.string(),
  durationMs: z.number().int().nonnegative().optional(),
  failureReason: z.string().optional(),
  applyType: z.enum(['easy-apply', 'external']).optional(),
  step: z.string().optional(),
  skipReason: z.string().optional(),
  attempts: z.number().int().nonnegative().optional(),
  screenshot: z.string().nullable().optional(),
  reviewReached: z.boolean().optional(),
  submitted: z.boolean().optional(),
});

export const agentRetryPolicySchema = z.object({
  maxAttempts: z.number().int().min(1).default(3),
  backoffMs: z.number().int().min(0).default(30000),
});

export const agentSearchPrefsSchema = z.object({
  keywords: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  experience: z.array(z.string()).default([]),
  remote: z.array(z.enum(['on-site', 'hybrid', 'remote'])).default([]),
  easyApplyOnly: z.boolean().default(false),
  maxJobsToCollect: z.number().int().min(1).default(20),
});

export const agentDecisionConfigSchema = z.object({
  requiredKeywordHits: z.number().int().min(0).default(1),
  companyBlacklist: z.array(z.string()).default([]),
  roleBlacklist: z.array(z.string()).default([]),
  maxApplications: z.number().int().min(0).default(5),
});

export const agentBehaviorConfigSchema = z.object({
  autoSubmitEasyApply: z.boolean().default(false),
  autoSubmitExternalApply: z.boolean().default(false),
  pauseAtReview: z.boolean().default(true),
  enableEasyApply: z.boolean().default(true),
  enableExternalApply: z.boolean().default(true),
  enableLinkedIn: z.boolean().default(true),
  enableGreenhouse: z.boolean().default(true),
  enableLever: z.boolean().default(true),
  enableAshby: z.boolean().default(true),
  enableWorkday: z.boolean().default(true),
  enableUniversal: z.boolean().default(true),
  retryPolicy: agentRetryPolicySchema.default({}),
  collectScreenshots: z.boolean().default(false),
});

export const agentConfigSchema = z.object({
  search: agentSearchPrefsSchema.default({}),
  decisions: agentDecisionConfigSchema.default({}),
  behavior: agentBehaviorConfigSchema.default({}),
});
