import type { AgentConfig } from '@/src/shared/types';

export const AGENT_CONFIG_FIXTURE: AgentConfig = {
  search: {
    keywords: ['software', 'engineer'],
    locations: ['Remote'],
    experience: [],
    remote: [],
    easyApplyOnly: false,
    maxJobsToCollect: 10,
  },
  decisions: {
    requiredKeywordHits: 1,
    companyBlacklist: [],
    roleBlacklist: [],
    maxApplications: 10,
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
    retryPolicy: { maxAttempts: 3, backoffMs: 0 },
    collectScreenshots: false,
  },
};
