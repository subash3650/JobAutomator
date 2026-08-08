import type { AgentConfig, AppConfig, FieldType, Profile, Templates } from './types';

export const EXTENSION_NAME = 'AI Job Hunter';

export const PLATFORM_LABELS: Record<string, string> = {
  linkedin: 'LinkedIn',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workday: 'Workday',
};

export const AGENT_STAGE_LABELS: Record<string, string> = {
  'session-started': 'Session Started',
  'browser-opened': 'Browser Opened',
  'linkedin-opened': 'LinkedIn Opened',
  'search-started': 'Search Started',
  'search-phrase': 'Search Phrase',
  'filters-applied': 'Filters Applied',
  'jobs-collected': 'Jobs Collected',
  'queue-built': 'Queue Built',
  'job-selected': 'Job Selected',
  'job-opened': 'Job Opened',
  'already-applied-check': 'Already Applied Check',
  'job-details-loaded': 'Job Details Loaded',
  'apply-method-detection': 'Apply Method Detection',
  'easy-apply-found': 'Easy Apply Found',
  'external-apply-found': 'External Apply Found',
  'easy-apply-clicked': 'Easy Apply Clicked',
  'waiting-for-modal': 'Waiting For Modal',
  'modal-opened': 'Modal Opened',
  'current-step': 'Current Step',
  'resume-selection': 'Resume Selection',
  'resume-upload': 'Resume Upload',
  'resume-uploaded': 'Resume Uploaded',
  'field-detection': 'Field Detection',
  'fields-filled': 'Fields Filled',
  'unknown-fields': 'Unknown Fields',
  'click-next': 'Click Next',
  waiting: 'Waiting',
  'external-link-opened': 'External Link Opened',
  'website-loaded': 'Website Loaded',
  'universal-form-started': 'Universal Form Started',
  'review-reached': 'Review Reached',
  'submit-button-found': 'Submit Button Found',
  submitted: 'Submitted',
  'application-complete': 'Application Complete',
  'tracker-saved': 'Tracker Saved',
  'returned-to-queue': 'Returned to Queue',
  'returned-to-search': 'Returned to Search',
  'queue-empty-error': 'Queue Error (Cleared Unexpectedly)',
};

export const SKIP_REASON_LABELS: Record<string, string> = {
  'already-applied': 'Already Applied',
  'no-apply-button': 'No Apply Button',
  'easy-apply-missing': 'Easy Apply Missing',
  'external-apply-unsupported': 'External Apply Unsupported',
  'application-closed': 'Application Closed',
  'minimum-experience-not-met': 'Minimum Experience Not Met',
  'manual-verification-required': 'Manual Verification Required',
  'navigation-failed': 'Navigation Failed',
  'platform-disabled': 'Platform Disabled',
  'apply-type-disabled': 'Apply Type Disabled',
  'unknown-error': 'Unknown Error',
};

export const DEFAULT_PROFILE: Profile = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  address: '',
  linkedin: '',
  github: '',
  portfolio: '',
  skills: [],
  experience: [],
  education: [],
  noticePeriod: '',
  salary: '',
  workAuthorization: '',
};

export const DEFAULT_TEMPLATES: Templates = {
  why_company:
    'I am excited about this role because it combines my experience with the problems your team is solving. I am looking for a company where I can have real impact, and this position aligns closely with my skills and career goals.',
  about_me:
    'I am a software engineer who enjoys building reliable, maintainable software. I care about clean code, pragmatic solutions, and working closely with product and design to ship things that matter.',
  strengths:
    'Problem solving, writing clean and maintainable code, debugging complex systems, and communicating clearly across teams.',
  weaknesses:
    'I sometimes spend too long polishing details; I have learned to timebox and prioritize impact over perfection.',
  salary: 'I am flexible and open to discussing a package that reflects market rate for this role and location.',
  notice_period: 'My notice period is {{notice_period}}.',
  availability: 'I am available to start immediately.',
  work_authorization: 'I am legally authorized to work in this location without sponsorship.',
};

export const DEFAULT_QUESTION_RULES: AppConfig['questionRules'] = [
  { keywords: ['why do you want to work', 'why are you interested in', 'why this company', 'why us', 'why join'], template: 'why_company' },
  { keywords: ['tell me about yourself', 'about yourself', 'introduce yourself'], template: 'about_me' },
  { keywords: ['greatest strength', 'what are your strengths', 'strength'], template: 'strengths' },
  { keywords: ['greatest weakness', 'what are your weaknesses', 'weakness'], template: 'weaknesses' },
  { keywords: ['salary expectation', 'compensation expectation', 'desired salary'], template: 'salary' },
  { keywords: ['notice period', 'how much notice', 'notice'], template: 'notice_period' },
  { keywords: ['when can you start', 'availability', 'available to start', 'start date'], template: 'availability' },
  { keywords: ['work authorization', 'legally authorized', 'right to work', 'visa sponsorship'], template: 'work_authorization' },
];

export const DEFAULT_CONFIG: AppConfig = {
  autoSubmit: false,
  pauseBeforeSubmit: true,
  dryRun: false,
  verificationMode: true,
  timing: {
    fillDelayMs: 120,
    nextStepDelayMs: 400,
    jitterMs: 150,
  },
  enabledPlatforms: ['linkedin'],
  questionRules: DEFAULT_QUESTION_RULES,
};

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  search: {
    keywords: [],
    locations: [],
    experience: [],
    remote: [],
    easyApplyOnly: false,
    maxJobsToCollect: 20,
  },
  decisions: {
    requiredKeywordHits: 1,
    companyBlacklist: [],
    roleBlacklist: [],
    maxApplications: 5,
  },
  behavior: {
    autoSubmitEasyApply: false,
    autoSubmitExternalApply: false,
    pauseAtReview: true,
    enableEasyApply: true,
    enableExternalApply: true,
    enableLinkedIn: true,
    enableGreenhouse: true,
    enableLever: true,
    enableAshby: true,
    enableWorkday: true,
    enableUniversal: true,
    retryPolicy: { maxAttempts: 3, backoffMs: 30000 },
    collectScreenshots: false,
  },
};

export const MIN_FILL_CONFIDENCE = 70;
export const OVERRIDE_CONFIDENCE = 100;

export const CONTEXT_EXCLUDE_WORDS = [
  'emergency contact',
  'reference',
  'spouse',
  'secondary',
  'alternate',
  'supervisor',
  'co-signer',
  'cosigner',
  'next of kin',
];

export const EEO_OPTOUT_PATTERN =
  /prefer not to say|prefer not to answer|decline to|don't (wish to )?disclose|do not (wish to )?disclose|not applicable|choose not to|opt out|i do not wish|no thanks/i;

export const STEP_TIMEOUT_MS = 8000;
export const MAX_STEPS = 20;
export const MAX_NOCHANGE_STEPS = 3;

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  fullName: 'Full Name',
  email: 'Email',
  phone: 'Phone',
  address: 'Address',
  city: 'City',
  state: 'State',
  zip: 'ZIP / Postal',
  linkedin: 'LinkedIn',
  github: 'GitHub',
  portfolio: 'Portfolio',
  resume: 'Resume',
  coverLetter: 'Cover Letter',
  skills: 'Skills',
  company: 'Company',
  title: 'Job Title',
  education: 'Education',
  noticePeriod: 'Notice Period',
  salary: 'Salary',
  workAuthorization: 'Work Authorization',
  gender: 'Gender',
  pronouns: 'Pronouns',
  consent: 'Consent',
  eeo: 'EEO',
  question: 'Question',
  unknown: 'Unknown',
};
