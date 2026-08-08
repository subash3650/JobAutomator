import { describe, expect, it } from 'vitest';
import {
  buildSearchUrl,
  buildSearchUrls,
  collectLinkedInPage,
  findJobCardElement,
  parseLocations,
  parseSearchPhrases,
  parseSearchResults,
  sanitizeJobTitle,
  type SearchCollectorDeps,
} from '@/src/agent/linkedin-search';
import type { AgentSearchPrefs } from '@/src/shared/types';

describe('findJobCardElement', () => {
  it('finds a card by data-job-id', () => {
    const doc = parse(`<div>${card(7, 'Engineer')}</div>`);
    const el = findJobCardElement(doc, '7');
    expect(el).not.toBeNull();
    expect(el?.getAttribute('data-job-id')).toBe('7');
  });

  it('finds a card via an anchor href to /jobs/view/{id}', () => {
    const doc = parse(`
      <div>
        <div class="job-card-container" data-job-id="9">
          <a href="https://www.linkedin.com/jobs/view/9?position=2">Role</a>
        </div>
      </div>
    `);
    const el = findJobCardElement(doc, '9');
    expect(el?.className).toContain('job-card-container');
  });

  it('returns null when the card is absent', () => {
    const doc = parse('<div></div>');
    expect(findJobCardElement(doc, '42')).toBeNull();
  });
});

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function prefs(partial: Partial<AgentSearchPrefs> = {}): AgentSearchPrefs {
  return {
    keywords: [],
    locations: [],
    experience: [],
    remote: [],
    easyApplyOnly: false,
    maxJobsToCollect: 20,
    ...partial,
  };
}

function card(jobId: number, title: string, extra = ''): string {
  return `
    <div class="job-card-container" data-job-id="${jobId}">
      <a class="job-card-container__link" href="https://www.linkedin.com/jobs/view/${jobId}?position=1">
        <span class="job-card-list__title">${title}</span>
      </a>
      <div class="artdeco-entity-lockup__subtitle">Acme Corp</div>
      <div class="job-card-container__metadata-wrapper">
        <span class="job-card-container__metadata-item">Remote</span>
      </div>
      ${extra}
    </div>`;
}

function makeDeps(doc: Document, batches: string[][]): { deps: SearchCollectorDeps; scrolls: number } {
  let index = -1;
  let scrolls = 0;
  return {
    get scrolls() {
      return scrolls;
    },
    deps: {
      async scroll(): Promise<void> {
        scrolls += 1;
        const next = batches[index + 1] ?? [];
        if (next.length) {
          index += 1;
          const container = doc.querySelector('body > div');
          if (container) container.innerHTML = next.join('');
        }
      },
      async wait(): Promise<void> {
        /* noop */
      },
    },
  };
}

describe('buildSearchUrl', () => {
  it('omits params when nothing is configured', () => {
    expect(buildSearchUrl(prefs())).toBe('https://www.linkedin.com/jobs/search/?');
  });

  it('encodes keywords and location', () => {
    const url = buildSearchUrl(prefs({ keywords: ['software engineer'], locations: ['Remote'] }));
    expect(url).toContain('keywords=software+engineer');
    expect(url).toContain('location=Remote');
  });

  it('maps experience and remote codes', () => {
    const url = buildSearchUrl(
      prefs({ experience: ['entry-level', 'Mid-Senior'], remote: ['remote', 'on-site'] }),
    );
    expect(url).toContain('f_E=2%2C4');
    expect(url).toContain('f_WT=3%2C1');
  });

  it('sets easy apply filter when enabled', () => {
    expect(buildSearchUrl(prefs({ easyApplyOnly: true }))).toContain('f_AL=true');
  });
});

describe('parseSearchPhrases', () => {
  it('keeps a single multi-word phrase intact', () => {
    expect(parseSearchPhrases('Java Developer')).toEqual(['Java Developer']);
  });

  it('keeps another multi-word phrase intact', () => {
    expect(parseSearchPhrases('Software Engineer')).toEqual(['Software Engineer']);
  });

  it('parses multiple lines into complete phrases', () => {
    const phrases = parseSearchPhrases(
      ['Java Developer', 'Software Engineer', 'Backend Developer', 'Spring Boot Developer'].join('\n'),
    );
    expect(phrases).toEqual(['Java Developer', 'Software Engineer', 'Backend Developer', 'Spring Boot Developer']);
  });

  it('parses comma-separated input as separate phrases', () => {
    expect(parseSearchPhrases('Java Developer, Software Engineer')).toEqual([
      'Java Developer',
      'Software Engineer',
    ]);
  });

  it('does not split phrases on internal whitespace', () => {
    const phrases = parseSearchPhrases('Spring Boot Developer\nJava Developer');
    expect(phrases[0]).toBe('Spring Boot Developer');
    expect(phrases[1]).toBe('Java Developer');
  });

  it('trims surrounding whitespace and drops empty lines', () => {
    expect(parseSearchPhrases('  Java Developer \n\n  Software Engineer  ')).toEqual([
      'Java Developer',
      'Software Engineer',
    ]);
  });

  it('returns an empty array for empty or blank input', () => {
    expect(parseSearchPhrases('')).toEqual([]);
    expect(parseSearchPhrases('  \n  , ,')).toEqual([]);
  });
});

describe('parseLocations', () => {
  it('parses comma-separated locations into separate entries', () => {
    expect(parseLocations('Remote, New York')).toEqual(['Remote', 'New York']);
  });

  it('parses one location per line', () => {
    expect(parseLocations(['Remote', 'New York', 'Austin'].join('\n'))).toEqual(['Remote', 'New York', 'Austin']);
  });

  it('supports mixing newlines and commas', () => {
    expect(parseLocations('Remote\nNew York, Austin\nChicago')).toEqual(['Remote', 'New York', 'Austin', 'Chicago']);
  });

  it('does not split a multi-word location name on spaces', () => {
    const locations = parseLocations('New York\nSan Francisco');
    expect(locations[0]).toBe('New York');
    expect(locations[1]).toBe('San Francisco');
  });

  it('trims whitespace and drops empty entries', () => {
    expect(parseLocations('  Remote \n\n  ,  Austin ,')).toEqual(['Remote', 'Austin']);
  });

  it('returns an empty array for blank input', () => {
    expect(parseLocations('')).toEqual([]);
    expect(parseLocations(' \n , ,')).toEqual([]);
  });

  it('normalizes into the search URL without splitting names', () => {
    const url = buildSearchUrl(prefs({ keywords: ['engineer'], locations: parseLocations('Remote\nNew York, Austin') }));
    expect(url).toContain('location=Remote%2CNew+York%2CAustin');
  });
});

describe('buildSearchUrls', () => {
  it('produces one URL per phrase without splitting on spaces', () => {
    const urls = buildSearchUrls(prefs({ keywords: ['Java Developer', 'Software Engineer'] }));
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('keywords=Java+Developer');
    expect(urls[1]).toContain('keywords=Software+Engineer');
  });

  it('keeps filters applied to every query', () => {
    const urls = buildSearchUrls(
      prefs({ keywords: ['Java Developer', 'Backend Developer'], locations: ['Remote'] }),
    );
    for (const url of urls) {
      expect(url).toContain('location=Remote');
    }
  });

  it('returns an empty array when there are no keywords', () => {
    expect(buildSearchUrls(prefs())).toEqual([]);
  });
});

describe('parseSearchResults', () => {
  it('extracts jobs from modern cards', () => {
    const doc = parse(`<html><body><div>${card(1, 'Engineer')}${card(2, 'Designer')}</div></body></html>`);
    const jobs = parseSearchResults(doc, new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      jobId: '1',
      title: 'Engineer',
      company: 'Acme Corp',
      location: 'Remote',
      url: 'https://www.linkedin.com/jobs/view/1?position=1',
      easyApply: false,
    });
  });

  it('detects easy apply badges', () => {
    const html = `<html><body><div>${card(
      1,
      'Engineer',
      '<span class="job-card-container__apply-method">Easy Apply</span>',
    )}</div></body></html>`;
    const jobs = parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs[0]?.easyApply).toBe(true);
  });

  it('detects modern easy apply badges via title attribute', () => {
    const html = `<html><body><div>${card(
      3,
      'Engineer',
      '<span title="Easy Apply">Easy Apply</span>',
    )}</div></body></html>`;
    const jobs = parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs[0]?.easyApply).toBe(true);
  });

  it('does not flag a card as easy apply without a badge', () => {
    const html = `<html><body><div>${card(4, 'Engineer')}</div></body></html>`;
    const jobs = parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs[0]?.easyApply).toBe(false);
  });

  it('skips cards without a title', () => {
    const html = `<html><body><div><div class="job-card-container" data-job-id="1"></div></div></body></html>`;
    expect(parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'))).toHaveLength(0);
  });

  it('falls back to a[href] when no job-card-container exists', () => {
    const html = `<html><body><div>
      <a href="https://www.linkedin.com/jobs/view/55">Legacy Role</a>
    </div></body></html>`;
    const jobs = parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ jobId: '55', title: 'Legacy Role' });
  });
});

describe('sanitizeJobTitle', () => {
  it('deduplicates a repeated title phrase', () => {
    expect(sanitizeJobTitle('Software Engineer Software Engineer')).toBe('Software Engineer');
  });

  it('strips a trailing with-verification badge after deduplication', () => {
    expect(sanitizeJobTitle('Software Engineer Software Engineer with verification')).toBe('Software Engineer');
  });

  it('strips a bare verification suffix', () => {
    expect(sanitizeJobTitle('Backend Engineer verification')).toBe('Backend Engineer');
  });

  it('strips easy apply / apply now suffixes', () => {
    expect(sanitizeJobTitle('Frontend Engineer Easy Apply')).toBe('Frontend Engineer');
    expect(sanitizeJobTitle('DevOps Engineer Apply Now')).toBe('DevOps Engineer');
  });

  it('collapses whitespace', () => {
    expect(sanitizeJobTitle('  Senior   Engineer  ')).toBe('Senior Engineer');
  });

  it('leaves normal titles untouched', () => {
    expect(sanitizeJobTitle('Senior Software Engineer')).toBe('Senior Software Engineer');
  });

  it('extracts a clean title from a modern card with sr-only duplicates', () => {
    const html = `<html><body><div>
      <div class="job-card-container" data-job-id="9">
        <a href="https://www.linkedin.com/jobs/view/9?position=1">
          <span class="sr-only">Software Engineer</span>
          <span class="job-card-list__title">
            Software Engineer
            <span>with verification</span>
          </span>
        </a>
      </div>
    </div></body></html>`;
    const jobs = parseSearchResults(parse(html), new URL('https://www.linkedin.com/jobs/search/'));
    expect(jobs[0]?.title).toBe('Software Engineer');
  });
});

describe('collectLinkedInPage', () => {
  it('scrolls until the max is reached', async () => {
    const base = new URL('https://www.linkedin.com/jobs/search/');
    const doc = parse(`<html><body><div>${card(1, 'A')}${card(2, 'B')}</div></body></html>`);
    const { deps, scrolls } = makeDeps(doc, [[card(3, 'C')], [card(4, 'D')]]);
    const { jobs } = await collectLinkedInPage(doc, base, deps, {
      maxJobs: 3,
      stableThreshold: 3,
      scrollWaitMs: 5,
      skipStableWait: true,
    });
    expect(jobs.map((j) => j.jobId)).toEqual(['1', '2', '3']);
    expect(scrolls).toBe(0);
  });

  it('deduplicates jobs across scrolls', async () => {
    const base = new URL('https://www.linkedin.com/jobs/search/');
    const doc = parse(`<html><body><div>${card(1, 'A')}</div></body></html>`);
    const { deps } = makeDeps(doc, [[card(1, 'A'), card(2, 'B')]]);
    const { jobs } = await collectLinkedInPage(doc, base, deps, {
      maxJobs: 10,
      stableThreshold: 2,
      scrollWaitMs: 5,
      skipStableWait: true,
    });
    expect(jobs.map((j) => j.jobId)).toEqual(['1', '2']);
  });

  it('stops after the stable threshold of empty scrolls', async () => {
    const base = new URL('https://www.linkedin.com/jobs/search/');
    const doc = parse(`<html><body><div>${card(1, 'A')}</div></body></html>`);
    let scrolls = 0;
    const deps: SearchCollectorDeps = {
      async scroll(): Promise<void> {
        scrolls += 1;
      },
      async wait(): Promise<void> {
        /* noop */
      },
    };
    const { jobs } = await collectLinkedInPage(doc, base, deps, {
      maxJobs: 10,
      stableThreshold: 2,
      scrollWaitMs: 5,
      skipStableWait: true,
    });
    expect(jobs.map((j) => j.jobId)).toEqual(['1']);
    expect(scrolls).toBe(2);
  });

  it('honors maxJobs when there are fewer scroll results', async () => {
    const base = new URL('https://www.linkedin.com/jobs/search/');
    const doc = parse(`<html><body><div>${card(1, 'A')}${card(2, 'B')}${card(3, 'C')}</div></body></html>`);
    const { deps } = makeDeps(doc, []);
    const { jobs } = await collectLinkedInPage(doc, base, deps, {
      maxJobs: 2,
      stableThreshold: 5,
      scrollWaitMs: 5,
      skipStableWait: true,
    });
    expect(jobs.map((j) => j.jobId)).toEqual(['1', '2']);
  });
});
