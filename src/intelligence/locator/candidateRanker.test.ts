import { describe, expect, it } from 'vitest';
import { CandidateRanker, rankCandidates } from '@/src/intelligence/locator/candidateRanker';
import { SCORING_THRESHOLDS } from '@/src/intelligence/utils/constants';
import type { ScoredCandidate, CandidateScores } from '@/src/intelligence/models/Candidate';
import { createMemoryManager } from '@/src/intelligence/memory/sessionMemory';
import type { SessionMemory } from '@/src/intelligence/models/Memory';

function makeScores(partial: Partial<CandidateScores> = {}): CandidateScores {
  return {
    text: 0,
    aria: 0,
    role: 0,
    selector: 0,
    position: 0,
    history: 0,
    visual: 0,
    semantic: 0,
    container: 0,
    ordinal: 0,
    ...partial
  };
}

function makeCandidate(id: string, scores: CandidateScores, selector: string): ScoredCandidate {
  return {
    elementId: id,
    intent: 'SUBMIT_FINAL',
    selector,
    scores,
    confidence: 0,
    reason: '',
    alternativeSelectors: [],
    elementSnapshot: null
  };
}

function makeMemory(): SessionMemory {
  return createMemoryManager().session;
}

describe('CandidateRanker', () => {
  it('ranks higher-scoring candidates first', () => {
    const strong = makeCandidate('strong', makeScores({ text: 0.9 }), '#strong');
    const weak = makeCandidate('weak', makeScores({ text: 0.2 }), '#weak');

    const result = new CandidateRanker().rank('SUBMIT_FINAL', [weak, strong], makeMemory());
    expect(result.winner?.elementId).toBe('strong');
    expect(result.ranked[0]?.elementId).toBe('strong');
  });

  it('returns null winner when below min confidence', () => {
    const low = makeCandidate('low', makeScores({ text: 0.1 }), '#low');
    const result = rankCandidates('SUBMIT_FINAL', [low], makeMemory(), { minConfidence: 0.5 });
    expect(result.winner).toBeNull();
    expect(result.confidence).toBe(0);
  });

  it('flags high confidence decisions above threshold', () => {
    const high = makeCandidate('high', makeScores({ text: 0.95, aria: 0.9, role: 0.85, selector: 0.8, position: 0.8, history: 0.8 }), '#high');
    const result = new CandidateRanker().rank('SUBMIT_FINAL', [high], makeMemory());
    expect(result.isHighConfidence).toBe(true);
    expect(result.winner?.confidence).toBeGreaterThanOrEqual(SCORING_THRESHOLDS.HIGH_CONFIDENCE);
  });

  it('applies a history boost for known successful selectors', () => {
    const memory = makeMemory();
    memory.knownElements.set('SUBMIT_FINAL:#submit', {
      elementId: 'submit',
      intent: 'SUBMIT_FINAL',
      selector: '#submit',
      score: 0.8,
      successCount: 3,
      failureCount: 1,
      lastSeen: Date.now(),
      platforms: ['linkedin'],
      states: []
    });

    const candidate = makeCandidate('submit', makeScores({ text: 0.6, history: 1 }), '#submit');
    const boosted = new CandidateRanker().rank('SUBMIT_FINAL', [candidate], memory);
    const unboosted = new CandidateRanker().rank('SUBMIT_FINAL', [candidate], makeMemory(), { applyHistoryBoost: false });

    expect(boosted.winner?.confidence).toBeGreaterThan(unboosted.winner?.confidence || 0);
  });

  it('limits ranked results to maxCandidates', () => {
    const candidates = Array.from({ length: 20 }, (_, i) =>
      makeCandidate(`c${i}`, makeScores({ text: 1 - i * 0.01 }), `#c${i}`)
    );
    const result = new CandidateRanker().rank('SUBMIT_FINAL', candidates, makeMemory(), { maxCandidates: 5 });
    expect(result.ranked.length).toBe(5);
  });

  it('builds a reasoning string', () => {
    const candidate = makeCandidate('c', makeScores({ text: 0.8 }), '#c');
    const result = new CandidateRanker().rank('SUBMIT_FINAL', [candidate], makeMemory());
    expect(result.reasoning).toContain('Winner c');
    expect(result.reasoning).toContain('SUBMIT_FINAL');
  });
});
