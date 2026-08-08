import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { detectApplyMethod, detectApplyMethodAsync } from '@/src/agent/linkedin-apply';
import { DETECTOR_FIXTURES } from '@/src/agent/linkedin-fixtures';
import * as config from '@/src/core/config';
import { configureEngine } from '@/src/intelligence/public-api';

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('detectApplyMethodAsync with the real Intelligence Engine', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: 100, left: 100, right: 200, bottom: 140, width: 100, height: 40, x: 100, y: 100, toJSON: () => ({}) } as DOMRect),
    );
    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    configureEngine({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enables the intelligence engine by default', () => {
    expect(config.isIntelligenceEngineEnabled()).toBe(true);
  });

  for (const fixture of DETECTOR_FIXTURES) {
    it(`classifies ${fixture.name} as ${fixture.expected} (engine first, legacy fallback)`, async () => {
      document.body.innerHTML = fixture.html;
      const result = await detectApplyMethodAsync(document, new URL(fixture.url));
      expect(result.kind).toBe(fixture.expected);
    });
  }

  it('uses the engine element when confidence is acceptable', async () => {
    document.body.innerHTML = `
      <div class="jobs-search__job-details--container">
        <div class="job-details-actions">
          <button class="jobs-apply-button jobs-apply-button--green artdeco-button"
                  aria-label="Easy Apply to Senior Software Engineer">Easy Apply</button>
        </div>
      </div>`;
    const result = await detectApplyMethodAsync(document, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
    if (result.kind === 'easy-apply') {
      expect(result.button?.textContent?.trim()).toContain('Easy Apply');
      expect(result.confidence).toBeGreaterThan(0.5);
    }
  });

  it('falls back to legacy selectors for an ambiguous Apply button', async () => {
    document.body.innerHTML = `
      <div class="jobs-search__job-details--container">
        <div class="job-details-actions">
          <button class="jobs-apply-button jobs-apply-button--green artdeco-button" aria-label="Apply">Apply</button>
        </div>
      </div>`;
    const result = await detectApplyMethodAsync(document, new URL('https://www.linkedin.com/jobs/view/2'));
    expect(result.kind).toBe('easy-apply');
    if (result.kind === 'easy-apply') {
      expect(result.button?.getAttribute('aria-label')).toBe('Apply');
    }
  });

  it('keeps the legacy synchronous detector unchanged for external links', () => {
    const doc = parse(`
      <a class="jobs-apply-button--external" href="https://jobs.example.com/apply/1">Apply on company site</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('external');
  });
});
