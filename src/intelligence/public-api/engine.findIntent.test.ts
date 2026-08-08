import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { createEngine } from './engine';
import {
  EASY_APPLY_MODERN_FIXTURE,
  EASY_APPLY_PLAIN_BUTTON_FIXTURE,
  EASY_APPLY_ROLE_BUTTON_FIXTURE,
  EASY_APPLY_DATA_TEST_FIXTURE,
  NO_APPLY_FIXTURE,
} from '../../agent/linkedin-fixtures';

describe('engine.findIntent integration', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: 100, left: 100, right: 200, bottom: 140, width: 100, height: 40, x: 100, y: 100, toJSON: () => ({}) } as DOMRect),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves the Easy Apply button on the modern LinkedIn fixture', async () => {
    document.body.innerHTML = EASY_APPLY_MODERN_FIXTURE;
    const engine = createEngine();

    const result = await engine.findIntent('QUICK_START_FLOW');

    expect(result.fallback).toBe(false);
    expect(result.element).not.toBeNull();
    expect(result.element?.textContent?.trim()).toContain('Easy Apply');
    expect(result.confidence).toBeGreaterThanOrEqual(0.45);
  });

  it('defers the ambiguous plain Apply button to the legacy fallback', async () => {
    document.body.innerHTML = EASY_APPLY_PLAIN_BUTTON_FIXTURE;
    const engine = createEngine();

    const result = await engine.findIntent('QUICK_START_FLOW');

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
  });

  it('resolves the role=button Easy Apply fixture', async () => {
    document.body.innerHTML = EASY_APPLY_ROLE_BUTTON_FIXTURE;
    const engine = createEngine();

    const result = await engine.findIntent('QUICK_START_FLOW');

    expect(result.fallback).toBe(false);
    expect(result.element?.getAttribute('role')).toBe('button');
    expect(result.element?.textContent?.trim()).toContain('Easy Apply');
  });

  it('resolves the data-test Easy Apply fixture', async () => {
    document.body.innerHTML = EASY_APPLY_DATA_TEST_FIXTURE;
    const engine = createEngine();

    const result = await engine.findIntent('QUICK_START_FLOW');

    expect(result.fallback).toBe(false);
    expect(result.element?.textContent?.trim()).toBe('Easy Apply');
  });

  it('falls back when no Easy Apply control is present', async () => {
    document.body.innerHTML = NO_APPLY_FIXTURE;
    const engine = createEngine();

    const result = await engine.findIntent('QUICK_START_FLOW');

    expect(result.element).toBeNull();
    expect(result.fallback).toBe(true);
  });
});
