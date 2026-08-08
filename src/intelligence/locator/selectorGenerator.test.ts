import { describe, expect, it } from 'vitest';
import { SelectorGenerator, generateSelectors, getBestSelector } from '@/src/intelligence/locator/selectorGenerator';
import type { ElementSnapshot } from '@/src/intelligence/models/Snapshot';

function makeElement(partial: Partial<ElementSnapshot>): ElementSnapshot {
  return {
    elementId: 'el1',
    tagName: 'button',
    text: '',
    accessibleName: '',
    ariaLabel: '',
    ariaRole: 'button',
    attributes: {},
    isVisible: true,
    isInViewport: true,
    isInteractive: true,
    isDisabled: false,
    boundingBox: null,
    ...partial
  } as ElementSnapshot;
}

describe('SelectorGenerator', () => {
  it('prefers id selectors', () => {
    const el = makeElement({ attributes: { id: 'submit-btn' } });
    const best = new SelectorGenerator().getBestSelector(el);
    expect(best).toBe('#submit-btn');
  });

  it('uses data-test attributes when no id', () => {
    const el = makeElement({ attributes: { 'data-testid': 'submit' } });
    const selectors = generateSelectors(el);
    expect(selectors[0]?.selector).toBe('[data-testid="submit"]');
    expect(selectors[0]?.category).toBe('data-test');
  });

  it('generates an aria selector from the accessible name', () => {
    const el = makeElement({ accessibleName: 'Submit Application' });
    const selectors = generateSelectors(el);
    expect(selectors.some(s => s.selector.includes('aria-label="Submit Application"'))).toBe(true);
  });

  it('generates a class selector', () => {
    const el = makeElement({ attributes: { class: 'artdeco-button primary' } });
    const selectors = generateSelectors(el);
    expect(selectors.some(s => s.category === 'class' && s.selector.startsWith('button.'))).toBe(true);
  });

  const gen = new SelectorGenerator();
  it('returns a tag fallback when nothing is available', () => {
    const el = makeElement({});
    expect(gen.getBestSelector(el)).toBe('button');
  });

  it('sorts selectors by reliability descending', () => {
    const el = makeElement({ attributes: { id: 'x', class: 'foo' }, accessibleName: 'label' });
    const selectors = gen.generateForElement(el);
    for (let i = 1; i < selectors.length; i++) {
      expect(selectors[i - 1]?.reliability ?? 0).toBeGreaterThanOrEqual(selectors[i]?.reliability ?? 0);
    }
  });

  it('getBestSelector returns empty string for empty element', () => {
    const el = makeElement({});
    el.tagName = '';
    el.ariaRole = '';
    expect(getBestSelector(el)).toBe('');
  });
});
