import { describe, expect, it } from 'vitest';
import { linkedinAdapter } from '@/src/adapters/linkedin';

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function url(path: string): URL {
  return new URL(`https://www.linkedin.com${path}`);
}

const JOB_HTML = `
<!doctype html><html><body>
  <h1 class="jobs-unified-top-card__job-title">Senior Software Engineer</h1>
  <a class="jobs-unified-top-card__company-name">Acme Corp</a>
  <span class="jobs-unified-top-card__bullet">Remote · New York, US</span>
  <div class="jobs-description__content"><p>We build great software.</p></div>
</body></html>
`;

const EASY_APPLY_HTML = `
<!doctype html><html><body>
  <div class="jobs-easy-apply-modal">
    <form class="jobs-easy-apply-form">
      <input name="first name" /><input name="last name" />
    </form>
  </div>
</body></html>
`;

describe('linkedinAdapter.matches', () => {
  it('matches www.linkedin.com', () => {
    expect(linkedinAdapter.matches(url('/jobs'))).toBe(true);
  });

  it('matches subdomains', () => {
    expect(linkedinAdapter.matches(new URL('https://www.linkedin.com/jobs/search'))).toBe(true);
  });

  it('rejects other hosts', () => {
    expect(linkedinAdapter.matches(new URL('https://google.com/jobs'))).toBe(false);
  });
});

describe('linkedinAdapter.detect', () => {
  it('detects a job posting page', () => {
    const doc = parse(JOB_HTML);
    const detection = linkedinAdapter.detect(doc, url('/jobs/view/123'));
    expect(detection).not.toBeNull();
    expect(detection?.pageType).toBe('job');
    expect(detection?.easyApplyOpen).toBe(false);
    expect(detection?.job?.title).toBe('Senior Software Engineer');
    expect(detection?.job?.company).toBe('Acme Corp');
    expect(detection?.job?.description).toContain('great software');
  });

  it('detects an open Easy Apply modal', () => {
    const doc = parse(EASY_APPLY_HTML);
    const detection = linkedinAdapter.detect(doc, url('/jobs/view/123'));
    expect(detection?.pageType).toBe('easy-apply');
    expect(detection?.easyApplyOpen).toBe(true);
  });

  it('detects a search page without a job detail', () => {
    const detection = linkedinAdapter.detect(parse('<html><body></body></html>'), url('/jobs/search'));
    expect(detection?.pageType).toBe('search');
  });

  it('returns unknown for non-jobs pages', () => {
    const detection = linkedinAdapter.detect(parse('<html><body></body></html>'), url('/in/someone'));
    expect(detection?.pageType).toBe('unknown');
  });

  it('returns null for non-linkedin URLs', () => {
    const doc = parse(JOB_HTML);
    const detection = linkedinAdapter.detect(doc, new URL('https://greenhouse.io/jobs/1'));
    expect(detection).toBeNull();
  });

  it('matches easy apply modal via role=dialog text fallback', () => {
    const html = `<!doctype html><html><body><div role="dialog"><h2>Easy Apply</h2></div></body></html>`;
    const detection = linkedinAdapter.detect(parse(html), url('/jobs/view/1'));
    expect(detection?.easyApplyOpen).toBe(true);
    expect(detection?.pageType).toBe('easy-apply');
  });
});
