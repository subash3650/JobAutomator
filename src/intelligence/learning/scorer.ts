import { LearningStoreManager } from './learningStore';
import type { ScoredCandidate } from '../models/Candidate';
import { PageState } from '../models/State';
import type { ScorerConfig } from '../models/Learning';

export interface ScoreAdjustment {
  score: number;
  boost: number;
  adjustedScore: number;
  confidence: number;
}

const DEFAULT_CONFIG: ScorerConfig = {
  historyWeight: 0.15,
  maxBoost: 0.3,
  decayFactor: 0.95,
  minSuccessForBoost: 2
};

export class LearningScorer {
  private config: ScorerConfig;

  constructor(
    private store: LearningStoreManager,
    config: Partial<ScorerConfig> = {}
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  adjustScore(candidate: ScoredCandidate, state: PageState): ScoreAdjustment {
    const signature = this.buildSignature(candidate);
    const boost = this.store.getBoost(signature, candidate.intent);
    const boostDetails = this.store.getBoostDetails(signature, candidate.intent);

    const confidence = this.computeConfidence(boostDetails);
    const appliedBoost = boost * confidence;

    return {
      score: candidate.confidence,
      boost: appliedBoost,
      adjustedScore: Math.min(candidate.confidence + appliedBoost, 1),
      confidence
    };
  }

  getBoostStats(candidate: ScoredCandidate): { boost: number; confidence: number } {
    const signature = this.buildSignature(candidate);
    const details = this.store.getBoostDetails(signature, candidate.intent);

    if (!details) {
      return { boost: 0, confidence: 0 };
    }

    return {
      boost: this.store.getBoost(signature, candidate.intent),
      confidence: this.computeConfidence(details)
    };
  }

  adjustScores(candidates: ScoredCandidate[], state: PageState): ScoredCandidate[] {
    return candidates.map(candidate => {
      const adjustment = this.adjustScore(candidate, state);
      return {
        ...candidate,
        confidence: adjustment.adjustedScore
      };
    });
  }

  private computeConfidence(details: { successCount: number; failureCount: number } | null): number {
    if (!details) return 0;

    const total = details.successCount + details.failureCount;
    if (total < this.config.minSuccessForBoost) return 0;

    return Math.min(details.successCount / total, 1);
  }

  private buildSignature(candidate: ScoredCandidate): string {
    const parts: string[] = [];

    if (candidate.elementSnapshot?.ariaLabel) {
      parts.push(`aria:${candidate.elementSnapshot.ariaLabel}`);
    }

    if (candidate.elementSnapshot?.text) {
      parts.push(`text:${candidate.elementSnapshot.text.slice(0, 50)}`);
    }

    if (candidate.elementSnapshot?.attributes['class']) {
      parts.push(`class:${candidate.elementSnapshot.attributes['class']}`);
    }

    return parts.join('|') || candidate.selector;
  }
}

export function adjustScore(
  store: LearningStoreManager,
  candidate: ScoredCandidate,
  state: PageState
): ScoreAdjustment {
  return new LearningScorer(store).adjustScore(candidate, state);
}