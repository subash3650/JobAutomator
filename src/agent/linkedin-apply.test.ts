import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  clickEasyApply,
  detectApplyMethod,
  detectApplyMethodAsync,
  easyApplyOpen,
  externalApplyUrl,
  openEasyApply,
} from '@/src/agent/linkedin-apply';
import { DETECTOR_FIXTURES } from '@/src/agent/linkedin-fixtures';
import * as bridge from '@/src/agent/intelligenceBridge';
import * as config from '@/src/core/config';

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('linkedin-apply', () => {
  it('detects Easy Apply when the apply button is visible', () => {
    const doc = parse(`
      <button class="jobs-apply-button" aria-label="Easy Apply to Engineer">Easy Apply</button>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('detects Easy Apply when the modal is already open', () => {
    const doc = parse(`
      <div class="jobs-easy-apply-modal">
        <form><input name="firstName" /></form>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('detects external apply links pointing off LinkedIn', () => {
    const doc = parse(`
      <a class="jobs-apply-button--external" href="https://jobs.example.com/apply/1">Apply on company site</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('external');
    if (result.kind === 'external') {
      expect(result.url).toBe('https://jobs.example.com/apply/1');
    }
  });

  it('ignores external links that point back to LinkedIn', () => {
    const doc = parse(`
      <a class="jobs-apply-button--external" href="https://www.linkedin.com/jobs/view/1">Apply</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
  });

  it('returns none when there is no apply method', () => {
    const doc = parse('<div><p>No apply button here</p></div>');
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
  });

  it('prefers Easy Apply when both an easy button and an external anchor exist', () => {
    const doc = parse(`
      <button class="jobs-apply-button">Easy Apply</button>
      <a class="jobs-apply-button--external" href="https://jobs.example.com/apply/1">Apply on company site</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('detects a generic off-site Apply anchor as external when no easy button exists', () => {
    const doc = parse(`
      <a aria-label="Apply to Engineer" href="https://jobs.example.com/apply/1">Apply</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('external');
    if (result.kind === 'external') {
      expect(result.url).toBe('https://jobs.example.com/apply/1');
    }
  });

  it('does not treat LinkedIn-internal Apply anchors as external', () => {
    const doc = parse(`
      <a aria-label="Apply to Engineer" href="/jobs/view/1">Apply</a>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
  });

  it('detects an Easy Apply button via text when no known selector matches', () => {
    const doc = parse(`
      <button>Apply with Easy Apply</button>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('clickEasyApply clicks the easy apply button', () => {
    const doc = parse(`
      <button class="jobs-apply-button">Easy Apply</button>
    `);
    const clicked = clickEasyApply(doc);
    expect(clicked).toBe(true);
  });

  it('clickEasyApply returns false when no button exists', () => {
    const doc = parse('<div></div>');
    expect(clickEasyApply(doc)).toBe(false);
  });

  it('easyApplyOpen returns true when the modal selector is visible', () => {
    const doc = parse(`
      <div class="jobs-easy-apply-modal">
        <form><input name="firstName" /></form>
      </div>
    `);
    expect(easyApplyOpen(doc)).toBe(true);
  });

  it('openEasyApply returns true when the modal is already open', async () => {
    const doc = parse(`
      <div class="jobs-easy-apply-modal">
        <form><input name="firstName" /></form>
      </div>
    `);
    expect(await openEasyApply(doc)).toBe(true);
  });

  it('openEasyApply clicks the button and waits for the modal', async () => {
    const doc = parse(`
      <button class="jobs-apply-button">Easy Apply</button>
    `);
    const result = openEasyApply(doc);
    const modal = doc.createElement('div');
    modal.className = 'jobs-easy-apply-modal';
    modal.innerHTML = '<form><input name="firstName" /></form>';
    doc.body.appendChild(modal);
    expect(await result).toBe(true);
  });

  it('openEasyApply returns false when there is no button', async () => {
    const doc = parse('<div></div>');
    expect(await openEasyApply(doc)).toBe(false);
  });

  it('externalApplyUrl extracts the external href', () => {
    const doc = parse(`
      <a class="jobs-apply-button--external" href="https://jobs.example.com/apply/9">Apply</a>
    `);
    const url = externalApplyUrl(doc, new URL('https://www.linkedin.com/jobs/view/9'));
    expect(url).toBe('https://jobs.example.com/apply/9');
  });

  it('externalApplyUrl returns null when no external link exists', () => {
    const doc = parse('<div></div>');
    expect(externalApplyUrl(doc, new URL('https://www.linkedin.com/jobs/view/9'))).toBeNull();
  });

  describe('detector fixtures', () => {
    for (const fixture of DETECTOR_FIXTURES) {
      it(`classifies ${fixture.name} as ${fixture.expected}`, () => {
        const doc = parse(`<html><body>${fixture.html}</body></html>`);
        const result = detectApplyMethod(doc, new URL(fixture.url));
        expect(result.kind).toBe(fixture.expected);
      });
    }
  });

  it('classifies a plain Apply button inside job details as easy apply', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button aria-label="Apply">Apply</button>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('classifies a role=button Easy Apply element as easy apply', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <div role="button" tabindex="0" aria-label="Easy Apply to Engineer">Easy Apply</div>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('does not treat a Save button as an apply method', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button aria-label="Save">Save</button>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
  });

  it('returns none with candidates and a reason when nothing matches', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button aria-label="Save">Save</button>
        <a href="/jobs/view/1">Back</a>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
    if (result.kind === 'none') {
      expect(result.reason).toContain('no apply button matched');
      expect(result.candidates.length).toBeGreaterThan(0);
      expect(result.candidates[0]).toMatchObject({
        tag: expect.any(String),
        text: expect.any(String),
        ariaLabel: expect.any(String),
        visible: expect.any(Boolean),
        disabled: expect.any(Boolean),
      });
    }
  });

  it('captures candidate hrefs for anchors', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <a data-test-external-apply-button href="https://jobs.example.com/apply/1">Apply</a>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('external');
    if (result.kind === 'external') {
      expect(result.url).toBe('https://jobs.example.com/apply/1');
      expect(result.confidence).toBe(0.95);
    }
  });

  it('ranks a selector-confirmed Easy Apply button at confidence 1', () => {
    const doc = parse(`
      <button class="jobs-apply-button" aria-label="Easy Apply to Engineer">Easy Apply</button>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
    if (result.kind === 'easy-apply') expect(result.confidence).toBe(1);
  });

  it('ranks a plain Apply button at lower confidence than a labelled Easy Apply button', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button aria-label="Apply">Apply</button>
        <button aria-label="Easy Apply to Engineer">Easy Apply</button>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
    if (result.kind === 'easy-apply') {
      expect(result.confidence).toBe(1);
      expect(result.button?.getAttribute('aria-label')).toBe('Easy Apply to Engineer');
    }
  });

  it('prefers easy apply over an external link even when the external anchor comes first', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <a data-test-external-apply-button href="https://jobs.example.com/apply/1">Apply</a>
        <button class="jobs-apply-button">Easy Apply</button>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('easy-apply');
  });

  it('ignores disabled buttons', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button class="jobs-apply-button" disabled>Easy Apply</button>
      </div>
    `);
    const result = detectApplyMethod(doc, new URL('https://www.linkedin.com/jobs/view/1'));
    expect(result.kind).toBe('none');
  });

  it('clickEasyApply clicks a plain Apply button in job details', () => {
    const doc = parse(`
      <div class="job-details-actions">
        <button aria-label="Apply">Apply</button>
      </div>
    `);
    expect(clickEasyApply(doc)).toBe(true);
  });

  describe('detectApplyMethodAsync', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('uses the intelligence engine when enabled and a usable element is found', async () => {
      const button = document.createElement('button');
      button.textContent = 'Easy Apply';
      const doc = parse('<div></div>');
      doc.body.appendChild(button);

      vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
      vi.spyOn(bridge, 'detectIntent').mockResolvedValue({
        element: button,
        confidence: 0.9,
        reasoning: ['Text similarity', 'ARIA'],
        usedKnowledge: ['intent:QUICK_START_FLOW'],
        fallback: false,
        executionTimeMs: 5,
        snapshotId: 'snap_1',
        timestamp: Date.now(),
      });

      const result = await detectApplyMethodAsync(doc, new URL('https://www.linkedin.com/jobs/view/1'));
      expect(result.kind).toBe('easy-apply');
      if (result.kind === 'easy-apply') {
        expect(result.button).toBe(button);
        expect(result.confidence).toBe(0.9);
      }
    });

    it('falls back to legacy selectors when the engine is disabled', async () => {
      vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(false);
      const doc = parse(`<button class="jobs-apply-button">Easy Apply</button>`);

      const result = await detectApplyMethodAsync(doc, new URL('https://www.linkedin.com/jobs/view/1'));
      expect(result.kind).toBe('easy-apply');
      if (result.kind === 'easy-apply') {
        expect(result.button?.classList.contains('jobs-apply-button')).toBe(true);
      }
    });

    it('falls back to legacy selectors when the engine returns no usable element', async () => {
      vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
      vi.spyOn(bridge, 'detectIntent').mockResolvedValue({
        element: null,
        confidence: 0.2,
        reasoning: ['No candidate above minimum threshold'],
        usedKnowledge: [],
        fallback: true,
        executionTimeMs: 5,
        snapshotId: 'snap_1',
        timestamp: Date.now(),
      });
      const doc = parse(`<button class="jobs-apply-button">Easy Apply</button>`);

      const result = await detectApplyMethodAsync(doc, new URL('https://www.linkedin.com/jobs/view/1'));
      expect(result.kind).toBe('easy-apply');
      if (result.kind === 'easy-apply') {
        expect(result.button?.classList.contains('jobs-apply-button')).toBe(true);
      }
    });
  });
});
