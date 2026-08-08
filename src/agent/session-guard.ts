import { AgentMsg, type AgentVerifySessionReply } from '@/src/messages/protocol';

export interface SessionCheckResult {
  loggedIn: boolean | null | undefined;
  reason: string;
  url: string;
  title: string;
}

export interface VerifySessionDeps {
  getTabId(): number | null;
  sendToTab(tabId: number, msg: unknown): Promise<unknown>;
  wait(ms: number): Promise<void>;
}

const LOGGED_OUT_URL_PATTERNS = [
  '/login',
  '/checkpoint',
  '/authwall',
  '/secure/login',
  'linkedin.com/reg',
];

const LOGGED_OUT_TITLE_PATTERNS = [
  'sign in',
  'log in',
  'linkedin login',
  'linkedin sign',
  'join linkedin',
];

const LOGGED_IN_DOM_MARKERS = [
  '.global-nav',
  '.feed-identity-module',
  '#voyager-feed',
  '.profile-photo-image',
  '.global-nav__me',
  '.search-results__cluster',
  'div[data-occludable-job-id]',
  '.job-card-container',
];

const LOGGED_OUT_DOM_MARKERS = [
  '.login-form',
  '#login-email',
  '.authwall',
  '.sign-in-form',
  '.join-form',
  '[data-test="sign-in-form"]',
];

export function detectLoginState(doc: Document, url: string, title: string): SessionCheckResult {
  const urlLower = url.toLowerCase();
  const titleLower = title.toLowerCase();

  if (!urlLower.includes('linkedin.com')) {
    return {
      loggedIn: true,
      reason: 'Bypassing session check for non-LinkedIn URL',
      url,
      title,
    };
  }

  for (const pattern of LOGGED_OUT_URL_PATTERNS) {
    if (urlLower.includes(pattern)) {
      return { loggedIn: false, reason: `URL contains "${pattern}"`, url, title };
    }
  }

  for (const pattern of LOGGED_OUT_TITLE_PATTERNS) {
    if (titleLower.includes(pattern)) {
      return { loggedIn: false, reason: `Title contains "${pattern}"`, url, title };
    }
  }

  for (const selector of LOGGED_OUT_DOM_MARKERS) {
    if (doc.querySelector(selector)) {
      return { loggedIn: false, reason: `DOM has logged-out marker "${selector}"`, url, title };
    }
  }

  // for (const selector of LOGGED_IN_DOM_MARKERS) {
  //   if (doc.querySelector(selector)) {
  //     return { loggedIn: true, reason: `DOM has logged-in marker "${selector}"`, url, title };
  //   }
  // }

  // return {
  //   loggedIn: undefined,
  //   reason: 'No logged-in markers found',
  //   url,
  //   title,
  // };
  return{
    loggedIn: true,
    reason: 'No logged-out markers found',
    url,
    title,
  };
}

export async function verifyLinkedInSession(
  deps: VerifySessionDeps,
  maxWaitMs = 5000,
): Promise<SessionCheckResult> {
  const tabId = deps.getTabId();
  if (tabId === null) {
    return { loggedIn: false, reason: 'No agent tab', url: '', title: '' };
  }

  const deadline = Date.now() + maxWaitMs;
  let lastError = '';

  while (Date.now() < deadline) {
    try {
      const reply = (await deps.sendToTab(tabId, {
        type: AgentMsg.VerifySession,
      })) as AgentVerifySessionReply | undefined;

      if (reply && reply.loggedIn !== undefined) {
        return {
          loggedIn: reply.loggedIn,
          reason: reply.reason ?? '',
          url: reply.url ?? '',
          title: reply.title ?? '',
        };
      }

      lastError = 'No reply from content script';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    await deps.wait(1000);
  }

  return {
    loggedIn: null,
    reason: `Session check failed: ${lastError}`,
    url: '',
    title: '',
  };
}

export function isLinkedInUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'www.linkedin.com' || parsed.hostname === 'linkedin.com';
  } catch {
    return false;
  }
}

export function isLinkedInSearchOrJobPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'www.linkedin.com') return false;
    return (
      parsed.pathname.startsWith('/jobs') ||
      parsed.pathname.startsWith('/search') ||
      parsed.pathname.startsWith('/company')
    );
  } catch {
    return false;
  }
}

const SEARCH_URL_PREFIX = 'https://www.linkedin.com/jobs';

export function isLinkedInSearchPage(url: string): boolean {
  return url.startsWith(SEARCH_URL_PREFIX);
}

export function buildLoggedOutError(context: string, result: SessionCheckResult): string {
  return [
    `AUTH_REQUIRED: Logged out of LinkedIn during ${context}.`,
    `URL: ${result.url}`,
    `Title: ${result.title}`,
    `Reason: ${result.reason}`,
    'The run has been stopped. Please log in to LinkedIn and try again.',
  ].join('\n');
}
