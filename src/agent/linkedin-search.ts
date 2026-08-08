import type { AgentSearchPrefs, QueueItemInput } from '@/src/shared/types';

const EXPERIENCE_CODES: Record<string, string> = {
  internship: '1',
  'entry-level': '2',
  entry: '2',
  associate: '3',
  'mid-senior': '4',
  'mid-senior-level': '4',
  senior: '4',
  director: '5',
  executive: '6',
};

const REMOTE_CODES: Record<string, string> = {
  'on-site': '1',
  onsite: '1',
  hybrid: '2',
  remote: '3',
};

export function parseSearchPhrases(input: string): string[] {
  return input
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseLocations(input: string): string[] {
  return parseSearchPhrases(input);
}

export function buildSearchUrl(prefs: AgentSearchPrefs, phrase?: string): string {
  const params = new URLSearchParams();
  const words = phrase !== undefined ? [phrase] : (prefs.keywords ?? []);
  const keywords = words.filter((k) => k.trim()).join(' ');
  if (keywords) params.set('keywords', keywords);
  const location = (prefs.locations ?? []).filter((l) => l.trim()).join(',');
  if (location) params.set('location', location);
  const experience = (prefs.experience ?? [])
    .map((e) => EXPERIENCE_CODES[e.trim().toLowerCase()])
    .filter((code): code is string => !!code);
  if (experience.length) params.set('f_E', experience.join(','));
  const remote = (prefs.remote ?? [])
    .map((r) => REMOTE_CODES[r.trim().toLowerCase()])
    .filter((code): code is string => !!code);
  if (remote.length) params.set('f_WT', remote.join(','));
  if (prefs.easyApplyOnly) params.set('f_AL', 'true');
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

export function buildSearchUrls(prefs: AgentSearchPrefs): string[] {
  return (prefs.keywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean)
    .map((phrase) => buildSearchUrl(prefs, phrase));
}

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? '';
}

function cleanWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function stripNoiseSuffixes(s: string): string {
  return s
    .replace(/\s*[-–•|]\s*(with\s+)?verification\s*$/i, '')
    .replace(/\s+with\s+verification\s*$/i, '')
    .replace(/\s+\bverification\b\s*$/i, '')
    .replace(/\s+\b(premium|promoted)\b\s*$/i, '')
    .replace(/\s+\beasy apply\b\s*$/i, '')
    .replace(/\s+\bapply now\b\s*$/i, '')
    .trim();
}

function collapseRepeatedPhrase(s: string): string {
  const trimmed = s.trim();
  const len = trimmed.length;
  for (let k = Math.floor(len / 2); k >= 3; k -= 1) {
    const phrase = trimmed.slice(0, k);
    let repeated = true;
    for (let i = k; i < len; i += k) {
      if (trimmed.slice(i, i + k) !== phrase) {
        repeated = false;
        break;
      }
    }
    if (repeated) return phrase;
    if (trimmed.slice(k).trimStart() === phrase) return phrase;
  }
  return trimmed;
}

const SR_HIDDEN_SELECTOR = '.sr-only, .visually-hidden';

export function visibleTextOf(el: Element): string {
  return (el.textContent ?? '').trim();
}

export function sanitizeJobTitle(raw: string): string {
  if (!raw) return '';
  return cleanWhitespace(collapseRepeatedPhrase(stripNoiseSuffixes(cleanWhitespace(raw))));
}

function resolveUrl(href: string | undefined, base: URL): string {
  if (!href) return base.href;
  try {
    return new URL(href, base).href;
  } catch {
    return base.href;
  }
}

function jobIdFromHref(href: string): string {
  const match = /\/jobs\/view\/(\d+)/.exec(href);
  return match?.[1] ?? '';
}

function isEasyApply(card: Element): boolean {
  const text = textOf(card).slice(0, 500);
  if (/easy apply/i.test(text)) return true;
  const badge = card.querySelector('[class*="easy-apply"], [data-test-easy-apply-badge], span[title="Easy Apply"]');
  if (badge && /easy apply/i.test(textOf(badge))) return true;
  return false;
}

function cardFromContainer(card: Element, base: URL, index: number): CardDiagnostic {
  const outerHTML = card.outerHTML?.slice(0, 2000) ?? '';
  const dataJobId = card.getAttribute('data-job-id') ?? '';
  const link = card.querySelector<HTMLAnchorElement>('a[href*="/jobs/view/"]');
  const href = link?.getAttribute('href') ?? '';
  const jobId = dataJobId || jobIdFromHref(href);

  const titleEl =
    card.querySelector('.job-card-list__title') ??
    card.querySelector('.artdeco-entity-lockup__title') ??
    card.querySelector('.base-search-card__title');
  const rawTitle = (titleEl?.textContent ?? link?.textContent ?? "").trim();
  const title = sanitizeJobTitle(rawTitle);

  const companyEl =
    card.querySelector('.artdeco-entity-lockup__subtitle') ??
    card.querySelector('.base-search-card__subtitle');
  const locationEl =
    card.querySelector('.job-card-container__metadata-item') ??
    card.querySelector('.job-search-card__location') ??
    card.querySelector('.base-search-card__metadata');

  const company = textOf(companyEl);
  const location = textOf(locationEl);
  const url = href ? resolveUrl(href, base) : (jobId ? `${base.origin}/jobs/view/${jobId}` : '');
  const easyApply = isEasyApply(card);

  const diag: CardDiagnostic = {
    index,
    jobId,
    title,
    company,
    location,
    url,
    easyApply,
    accepted: false,
    rejectedReason: null,
    outerHTML,
  };

  if (!jobId && !href) {
    diag.rejectedReason = 'Missing jobId and href';
    return diag;
  }
  if (!title) {
    diag.rejectedReason = 'Missing title';
    return diag;
  }
  if (!url) {
    diag.rejectedReason = 'Missing url';
    return diag;
  }

  diag.accepted = true;
  return diag;
}

function cardFromLink(a: HTMLAnchorElement, base: URL, index: number): CardDiagnostic {
  const outerHTML = a.outerHTML?.slice(0, 2000) ?? '';
  const href = a.getAttribute('href') ?? '';
  const jobId = jobIdFromHref(href);
  const rawTitle = visibleTextOf(a);
  const title = sanitizeJobTitle(rawTitle);
  const url = resolveUrl(href, base);

  const diag: CardDiagnostic = {
    index,
    jobId,
    title,
    company: '',
    location: '',
    url,
    easyApply: false,
    accepted: false,
    rejectedReason: null,
    outerHTML,
  };

  if (!jobId) {
    diag.rejectedReason = 'Missing jobId (no /jobs/view/ in href)';
    return diag;
  }
  if (!title) {
    diag.rejectedReason = 'Missing title';
    return diag;
  }

  diag.accepted = true;
  return diag;
}

function countCards(doc: Document): number {
  return doc.querySelectorAll('div.job-card-container[data-job-id]').length ||
    doc.querySelectorAll('.job-card-container').length ||
    doc.querySelectorAll('a[href*="/jobs/view/"]').length;
}

function parseAllCards(doc: Document, base: URL): { results: QueueItemInput[]; diagnostics: ParseDiagnostics } {
  const results: QueueItemInput[] = [];
  const seen = new Set<string>();
  const cardDetails: CardDiagnostic[] = [];
  const reasons: Record<string, number> = {};
  let index = 0;

  const containers = doc.querySelectorAll('div.job-card-container[data-job-id]');
  if (containers.length > 0) {
    for (const card of Array.from(containers)) {
      const diag = cardFromContainer(card, base, index++);
      console.log("CARD", {
    index: diag.index,
    accepted: diag.accepted,
    reason: diag.rejectedReason,
    jobId: diag.jobId,
    title: diag.title,
    url: diag.url
});
      cardDetails.push(diag);
      if (diag.accepted && !seen.has(diag.jobId)) {
        seen.add(diag.jobId);
        results.push({
          jobId: diag.jobId,
          title: diag.title,
          company: diag.company,
          location: diag.location,
          url: diag.url,
          easyApply: diag.easyApply,
        });
      } else if (!diag.accepted) {
        reasons[diag.rejectedReason ?? 'Unknown'] = (reasons[diag.rejectedReason ?? 'Unknown'] ?? 0) + 1;
      }
    }
    return {
      results,
      diagnostics: {
        cardsFound: containers.length,
        cardsParsed: results.length,
        cardsRejected: cardDetails.filter((d) => !d.accepted).length,
        reasons,
        cardDetails,
        rejectedHtmlSamples: cardDetails.filter((d) => !d.accepted).slice(0, 3).map((d) => d.outerHTML),
      },
    };
  }

  const fallbackContainers = doc.querySelectorAll('.job-card-container');
  if (fallbackContainers.length > 0) {
    for (const card of Array.from(fallbackContainers)) {
      const diag = cardFromContainer(card, base, index++);
      cardDetails.push(diag);
      if (diag.accepted && !seen.has(diag.jobId)) {
        seen.add(diag.jobId);
        results.push({
          jobId: diag.jobId,
          title: diag.title,
          company: diag.company,
          location: diag.location,
          url: diag.url,
          easyApply: diag.easyApply,
        });
      } else if (!diag.accepted) {
        reasons[diag.rejectedReason ?? 'Unknown'] = (reasons[diag.rejectedReason ?? 'Unknown'] ?? 0) + 1;
      }
    }
    return {
      results,
      diagnostics: {
        cardsFound: fallbackContainers.length,
        cardsParsed: results.length,
        cardsRejected: cardDetails.filter((d) => !d.accepted).length,
        reasons,
        cardDetails,
        rejectedHtmlSamples: cardDetails.filter((d) => !d.accepted).slice(0, 3).map((d) => d.outerHTML),
      },
    };
  }

  const links = doc.querySelectorAll<HTMLAnchorElement>('a[href*="/jobs/view/"]');
  for (const a of Array.from(links)) {
    const diag = cardFromLink(a, base, index++);
    cardDetails.push(diag);
    if (diag.accepted && !seen.has(diag.jobId)) {
      seen.add(diag.jobId);
      results.push({
        jobId: diag.jobId,
        title: diag.title,
        company: diag.company,
        location: diag.location,
        url: diag.url,
        easyApply: diag.easyApply,
      });
    } else if (!diag.accepted) {
      reasons[diag.rejectedReason ?? 'Unknown'] = (reasons[diag.rejectedReason ?? 'Unknown'] ?? 0) + 1;
    }
  }

  return {
    results,
    diagnostics: {
      cardsFound: links.length,
      cardsParsed: results.length,
      cardsRejected: cardDetails.filter((d) => !d.accepted).length,
      reasons,
      cardDetails,
      rejectedHtmlSamples: cardDetails.filter((d) => !d.accepted).slice(0, 3).map((d) => d.outerHTML),
    },
  };
}

function printDiagnostics(doc: Document, parsedCount: number): void {
  const containers = doc.querySelectorAll('div.job-card-container[data-job-id]');
  const fallbackContainers = doc.querySelectorAll('.job-card-container');
  const links = doc.querySelectorAll('a[href*="/jobs/view/"]');

  console.log(`[COLLECT-DIAG] Parsed ${parsedCount} jobs`);
  console.log(`[COLLECT-DIAG] div.job-card-container[data-job-id]: ${containers.length}`);
  console.log(`[COLLECT-DIAG] .job-card-container: ${fallbackContainers.length}`);
  console.log(`[COLLECT-DIAG] a[href*="/jobs/view/"]: ${links.length}`);

  if (containers.length > 0 || fallbackContainers.length > 0) {
    const cards = containers.length > 0 ? containers : fallbackContainers;
    for (let i = 0; i < Math.min(3, cards.length); i++) {
      console.log(`[COLLECT-DIAG] Card ${i} outerHTML:`, cards[i]?.outerHTML?.slice(0, 1000) ?? '(null)');
    }
  }
}

function printParseDiagnostics(diag: ParseDiagnostics): void {
  console.log(`[PARSE] Cards Found: ${diag.cardsFound}`);
  console.log(`[PARSE] Cards Parsed: ${diag.cardsParsed}`);
  console.log(`[PARSE] Cards Rejected: ${diag.cardsRejected}`);

  if (Object.keys(diag.reasons).length > 0) {
    console.log('[PARSE] Reasons histogram:');
    for (const [reason, count] of Object.entries(diag.reasons)) {
      console.log(`[PARSE]   ${reason}: ${count}`);
    }
  }

  for (const card of diag.cardDetails) {
    const status = card.accepted ? 'ACCEPTED' : `REJECTED (${card.rejectedReason})`;
    console.log(`[PARSE] Card ${card.index}: jobId="${card.jobId}" title="${card.title}" company="${card.company}" location="${card.location}" url="${card.url}" easyApply=${card.easyApply} → ${status}`);
  }

  if (diag.rejectedHtmlSamples.length > 0) {
    console.log('[PARSE] Rejected card outerHTML samples:');
    for (let i = 0; i < diag.rejectedHtmlSamples.length; i++) {
      console.log(`[PARSE]   Rejected ${i}: ${diag.rejectedHtmlSamples[i]?.slice(0, 1500) ?? '(empty)'}`);
    }
  }
}

function mergeDiagnostics(a: ParseDiagnostics, b: ParseDiagnostics): ParseDiagnostics {
  const reasons = { ...a.reasons };
  for (const [r, c] of Object.entries(b.reasons)) {
    reasons[r] = (reasons[r] ?? 0) + c;
  }
  return {
    cardsFound: a.cardsFound + b.cardsFound,
    cardsParsed: a.cardsParsed + b.cardsParsed,
    cardsRejected: a.cardsRejected + b.cardsRejected,
    reasons,
    cardDetails: [...a.cardDetails, ...b.cardDetails],
    rejectedHtmlSamples: [...a.rejectedHtmlSamples, ...b.rejectedHtmlSamples].slice(0, 10),
  };
}

export function parseSearchResults(doc: Document, base: URL): QueueItemInput[] {
  return parseAllCards(doc, base).results;
}

export function parseSearchResultsWithDiagnostics(doc: Document, base: URL): { results: QueueItemInput[]; diagnostics: ParseDiagnostics } {
  return parseAllCards(doc, base);
}

export function findJobCardElement(doc: Document, jobId: string): Element | null {
  if (!jobId) return null;
  const byDataId = doc.querySelector(`div.job-card-container[data-job-id="${jobId}"]`);
  if (byDataId) return byDataId;
  const byFallback = doc.querySelector(`.job-card-container[data-job-id="${jobId}"]`);
  if (byFallback) return byFallback;
  const byHref = doc.querySelector(`a[href*="/jobs/view/${jobId}"]`);
  if (byHref) return byHref.closest('.job-card-container') ?? byHref;
  return null;
}

export interface CardDiagnostic {
  index: number;
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  easyApply: boolean;
  accepted: boolean;
  rejectedReason: string | null;
  outerHTML: string;
}

export interface ParseDiagnostics {
  cardsFound: number;
  cardsParsed: number;
  cardsRejected: number;
  reasons: Record<string, number>;
  cardDetails: CardDiagnostic[];
  rejectedHtmlSamples: string[];
}

export interface SearchCollectorDeps {
  scroll(): Promise<void>;
  wait(ms: number): Promise<void>;
}

export interface CollectOptions {
  maxJobs: number;
  stableThreshold: number;
  scrollWaitMs: number;
  firstCardTimeoutMs?: number;
  skipStableWait?: boolean;
}

async function waitForStablePage(
  doc: Document,
  deps: SearchCollectorDeps,
  timeoutMs: number,
): Promise<{ ready: boolean; reason: string }> {
  const deadline = Date.now() + timeoutMs;
  let lastCount = -1;
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (doc.readyState !== 'complete') {
      await deps.wait(500);
      continue;
    }

    const main = doc.querySelector('main');
    if (!main) {
      await deps.wait(500);
      continue;
    }

    const count = countCards(doc);
    if (count === 0) {
      stableSince = 0;
      lastCount = 0;
      await deps.wait(500);
      continue;
    }

    if (count !== lastCount) {
      lastCount = count;
      stableSince = Date.now();
      await deps.wait(500);
      continue;
    }

    if (stableSince === 0) stableSince = Date.now();

    if (Date.now() - stableSince >= 2000) {
      return { ready: true, reason: `stable at ${count} cards` };
    }

    await deps.wait(500);
  }

  const finalCount = countCards(doc);
  return { ready: finalCount > 0, reason: `timeout, found ${finalCount} cards` };
}

export async function collectLinkedInPage(
  doc: Document,
  base: URL,
  deps: SearchCollectorDeps,
  options: CollectOptions,
): Promise<{ jobs: QueueItemInput[]; diagnostics: ParseDiagnostics }> {
  const timeout = options.firstCardTimeoutMs ?? 30000;

  if (!options.skipStableWait) {
    console.log(`[COLLECT] Waiting for stable page (timeout ${timeout}ms)...`);
    const stable = await waitForStablePage(doc, deps, timeout);
    console.log(`[COLLECT] Page stable: ${stable.ready} — ${stable.reason}`);

    if (!stable.ready) {
      const containerCount = doc.querySelectorAll('div.job-card-container[data-job-id]').length ||
        doc.querySelectorAll('.job-card-container').length;
      const linkCount = doc.querySelectorAll('a[href*="/jobs/view/"]').length;
      console.log(`[COLLECT] FAIL: no stable cards. containers=${containerCount} links=${linkCount}`);
      return { jobs: [], diagnostics: { cardsFound: 0, cardsParsed: 0, cardsRejected: 0, reasons: {}, cardDetails: [], rejectedHtmlSamples: [] } };
    }
  }

  const { results: initial, diagnostics: initialDiag } = parseAllCards(doc, base);
  printParseDiagnostics(initialDiag);

  if (initial.length === 0) {
    return { jobs: [], diagnostics: initialDiag };
  }

  const seen = new Set(initial.map((j) => j.jobId));
  const collected = [...initial];
  let allDiag = { ...initialDiag };

  let emptyScrolls = 0;

  while (collected.length < options.maxJobs) {
    if (emptyScrolls >= options.stableThreshold) break;
    await deps.scroll();
    await deps.wait(options.scrollWaitMs);

    console.log("========== COLLECT START ==========");
console.log("URL:", location.href);
console.log("readyState:", document.readyState);

console.log(
  "job-card-container:",
  document.querySelectorAll(".job-card-container").length
);

console.log(
  "job-card-container[data-job-id]:",
  document.querySelectorAll("div.job-card-container[data-job-id]").length
);

console.log(
  "jobs/view links:",
  document.querySelectorAll('a[href*="/jobs/view/"]').length
);

    const { results: batch, diagnostics: batchDiag } = parseAllCards(doc, base);
    let added = 0;
    for (const item of batch) {
      if (seen.has(item.jobId)) continue;
      seen.add(item.jobId);
      collected.push(item);
      added += 1;
    }
    emptyScrolls = added === 0 ? emptyScrolls + 1 : 0;
    allDiag = mergeDiagnostics(allDiag, batchDiag);
  }

  console.log(`[COLLECT] Done: ${collected.length} jobs collected`);
  return { jobs: collected.slice(0, options.maxJobs), diagnostics: allDiag };
}
