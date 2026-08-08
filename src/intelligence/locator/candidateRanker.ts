import type { ScoredCandidate, CandidateScores, RankedCandidates } from '../models/Candidate';
import type { SessionMemory } from '../models/Memory';
import { SCORING_WEIGHTS, SCORING_THRESHOLDS } from '../utils/constants';
import { logger } from '../utils/logging';

export interface RankOptions {
  maxCandidates?: number;
  minConfidence?: number;
  applyHistoryBoost?: boolean;
  applyPositionBoost?: boolean;
}

export interface RankResult {
  winner: ScoredCandidate | null;
  ranked: ScoredCandidate[];
  confidence: number;
  isHighConfidence: boolean;
  reasoning: string;
}

const DEFAULT_RANK_OPTIONS: RankOptions = {
  maxCandidates: 10,
  minConfidence: 0.3,
  applyHistoryBoost: true,
  applyPositionBoost: true
};

export class CandidateRanker {
  rank(
    intent: string,
    candidates: ScoredCandidate[],
    memory: SessionMemory,
    options: RankOptions = {}
  ): RankResult {
    const opts = { ...DEFAULT_RANK_OPTIONS, ...options };
    const ranked = this.applyScoring(intent, candidates, memory, opts);

    ranked.sort((a, b) => b.confidence - a.confidence);

    let winner = ranked[0] || null;

    if (winner && winner.confidence < opts.minConfidence!) {
      winner = null;
    }

    const isHighConfidence = winner !== null && winner.confidence >= SCORING_THRESHOLDS.HIGH_CONFIDENCE;

    const reasoning = this.buildReasoning(intent, winner, ranked, isHighConfidence);

    logger.debug(`Ranked ${ranked.length} candidates for "${intent}": ${winner ? winner.elementId : 'none'}`, {
      winnerConfidence: winner?.confidence.toFixed(2)
    });

    return {
      winner,
      ranked: ranked.slice(0, opts.maxCandidates),
      confidence: winner?.confidence || 0,
      isHighConfidence,
      reasoning
    };
  }

  private applyScoring(
    intent: string,
    candidates: ScoredCandidate[],
    memory: SessionMemory,
    options: RankOptions
  ): ScoredCandidate[] {
    const weights = SCORING_WEIGHTS;

    return candidates.map(candidate => {
      let textWeight = weights.TEXT;
      let ariaWeight = weights.ARIA;
      let roleWeight = weights.ROLE;
      let selectorWeight = weights.SELECTOR;
      let positionWeight = weights.POSITION;
      let historyWeight = weights.HISTORY;

      if (options.applyHistoryBoost) {
        const known = this.getKnownBoost(intent, candidate, memory);
        historyWeight += known * 0.15;
      }

      if (options.applyPositionBoost) {
        const positionBoost = this.getPositionBoost(candidate);
        positionWeight += positionBoost * 0.1;
      }

      const totalWeight = textWeight + ariaWeight + roleWeight + selectorWeight + positionWeight + historyWeight;

      const confidence =
        (candidate.scores.text * textWeight +
         candidate.scores.aria * ariaWeight +
         candidate.scores.role * roleWeight +
         candidate.scores.selector * selectorWeight +
         candidate.scores.position * positionWeight +
         candidate.scores.history * historyWeight) / totalWeight;

      const boost = candidate.scores.visual * 0.05 + candidate.scores.semantic * 0.05;
      const finalConfidence = Math.min(confidence + boost, 1);

      return {
        ...candidate,
        confidence: finalConfidence,
        scores: {
          ...candidate.scores,
          history: Math.max(candidate.scores.history, this.getHistoryScore(intent, candidate, memory))
        }
      };
    });
  }

  private getKnownBoost(intent: string, candidate: ScoredCandidate, memory: SessionMemory): number {
    const known = memory.knownElements.get(`${intent}:${candidate.selector}`);
    if (!known) return 0;

    const total = known.successCount + known.failureCount;
    if (total === 0) return 0;

    return known.successCount / total;
  }

  private getHistoryScore(intent: string, candidate: ScoredCandidate, memory: SessionMemory): number {
    const known = memory.knownElements.get(`${intent}:${candidate.selector}`);
    if (!known) return candidate.scores.history;

    const total = known.successCount + known.failureCount;
    return total === 0 ? candidate.scores.history : known.successCount / total;
  }

  private getPositionBoost(candidate: ScoredCandidate): number {
    const box = candidate.elementSnapshot?.boundingBox;
    if (!box) return 0;

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    if (box.bottom > viewportHeight * 0.7) return 0.5;
    if (box.top < viewportHeight * 0.3) return 0.3;

    return 0;
  }

  private buildReasoning(
    intent: string,
    winner: ScoredCandidate | null,
    ranked: ScoredCandidate[],
    isHighConfidence: boolean
  ): string {
    if (!winner) {
      return `No candidate met the confidence threshold for "${intent}"`;
    }

    const topScores = ranked
      .slice(0, 3)
      .map(c => `${c.elementId}:${c.confidence.toFixed(2)}`)
      .join(', ');

    return `Winner ${winner.elementId} (${winner.confidence.toFixed(2)}) for "${intent}". Top: ${topScores}. ${
      isHighConfidence ? 'High confidence decision.' : 'Low confidence decision.'
    }`;
  }
}

export function rankCandidates(
  intent: string,
  candidates: ScoredCandidate[],
  memory: SessionMemory,
  options?: RankOptions
): RankResult {
  return new CandidateRanker().rank(intent, candidates, memory, options);
}

export function buildRankedCandidates(
  intent: string,
  candidates: ScoredCandidate[],
  winner: ScoredCandidate | null
): RankedCandidates {
  return {
    intent,
    candidates,
    winner,
    timestamp: Date.now()
  };
}