import { describe, expect, it, vi, beforeEach } from 'vitest';
import { detectIntent, INTENT_QUICK_START_FLOW } from './intelligenceBridge';
import * as config from '@/src/core/config';
import * as publicApi from '@/src/intelligence/public-api';
import type { IntelligenceEngine } from '@/src/intelligence/public-api';
import type { IntentResult } from '@/src/intelligence/models/Decision';

function makeResult(partial: Partial<IntentResult>): IntentResult {
  return {
    element: null,
    intent: INTENT_QUICK_START_FLOW,
    confidence: 0,
    reasoning: [],
    usedKnowledge: [],
    fallback: true,
    executionTimeMs: 5,
    candidates: [],
    snapshotId: 'snap_1',
    timestamp: Date.now(),
    ...partial,
  };
}

function mockEngine(findIntent: unknown): void {
  vi.spyOn(publicApi, 'getEngine').mockReturnValue({
    findIntent,
  } as unknown as IntelligenceEngine);
}

describe('intelligenceBridge', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('returns fallback when the intelligence engine is disabled', async () => {
    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(false);

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
    );

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
    expect(result.reasoning).toContain('Intelligence engine disabled');
  });

  it('returns the element when the engine finds a usable candidate', async () => {
    const button = document.createElement('button');
    button.textContent = 'Easy Apply';
    document.body.appendChild(button);

    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    mockEngine(
      vi.fn().mockResolvedValue(
        makeResult({
          element: button,
          confidence: 0.9,
          fallback: false,
          reasoning: ['Winner el_1 (0.90)', 'Text similarity', 'ARIA'],
          usedKnowledge: ['intent:QUICK_START_FLOW', 'platform:linkedin'],
        }),
      ),
    );

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
    );

    expect(result.fallback).toBe(false);
    expect(result.element).toBe(button);
    expect(result.confidence).toBe(0.9);
    expect(result.usedKnowledge).toContain('intent:QUICK_START_FLOW');
    expect(result.reasoning).toContain('Text similarity');
  });

  it('falls back when the engine did not resolve an element', async () => {
    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    mockEngine(vi.fn().mockResolvedValue(makeResult({ element: null, confidence: 0.8, fallback: false })));

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
    );

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
  });

  it('falls back when confidence is below the preferred threshold', async () => {
    const button = document.createElement('button');
    button.textContent = 'Apply';
    document.body.appendChild(button);

    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    mockEngine(
      vi.fn().mockResolvedValue(makeResult({ element: button, confidence: 0.5, fallback: true })),
    );

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
    );

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
  });

  it('falls back when a minConfidence option is not met', async () => {
    const button = document.createElement('button');
    button.textContent = 'Easy Apply';
    document.body.appendChild(button);

    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    mockEngine(
      vi.fn().mockResolvedValue(makeResult({ element: button, confidence: 0.6, fallback: false })),
    );

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
      { minConfidence: 0.7 },
    );

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
  });

  it('falls back when the engine throws', async () => {
    vi.spyOn(config, 'isIntelligenceEngineEnabled').mockReturnValue(true);
    mockEngine(vi.fn().mockRejectedValue(new Error('snapshot failed')));

    const result = await detectIntent(
      document,
      new URL('https://linkedin.com/jobs/view/1'),
      INTENT_QUICK_START_FLOW,
    );

    expect(result.fallback).toBe(true);
    expect(result.element).toBeNull();
    expect(result.reasoning.some((r) => r.includes('snapshot failed'))).toBe(true);
  });
});
