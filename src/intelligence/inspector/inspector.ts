import type { InspectionData, InspectedCandidate, InspectionOptions } from '../models/Inspection';
import type { PageState } from '../models/State';
import type { ScoredCandidate, CandidateScores } from '../models/Candidate';
import type { PageSnapshot } from '../models/Snapshot';
import type { SessionMemory } from '../models/Memory';
import { CandidateBuilder } from '../locator/candidateBuilder';
import { CandidateRanker } from '../locator/candidateRanker';
import { capturePageSnapshot } from '../snapshot/pageSnapshot';
import { PageClassifier } from '../understanding/pageClassifier';
import { SCORING_WEIGHTS } from '../utils/constants';
import { logger } from '../utils/logging';

export class Inspector {
  private candidateBuilder: CandidateBuilder;
  private candidateRanker: CandidateRanker;
  private classifier: PageClassifier;

  constructor() {
    this.candidateBuilder = new CandidateBuilder();
    this.candidateRanker = new CandidateRanker();
    this.classifier = new PageClassifier();
  }

  async inspect(options: InspectionOptions): Promise<InspectionData> {
    const started = Date.now();
    const snapshot = capturePageSnapshot();
    const memory = this.createEmptyMemory();
    const classification = this.classifier.classify(snapshot);

    const rawCandidates = this.candidateBuilder.buildCandidates(options.intent, snapshot, memory);
    const ranked = this.candidateRanker.rank(options.intent, rawCandidates, memory, {
      maxCandidates: options.maxCandidates || 10,
      minConfidence: options.minScore || 0.3
    });

    const inspected = ranked.ranked.map((candidate, index) => {
      const inspectedCandidate = this.toInspected(candidate, index + 1, rawCandidates);
      return inspectedCandidate;
    });

    const winner = ranked.winner ? this.toInspected(ranked.winner, 1, rawCandidates) : null;

    const data: InspectionData = {
      intent: options.intent,
      timestamp: Date.now(),
      snapshotId: snapshot.id,
      candidates: inspected,
      winner,
      reasoning: ranked.reasoning,
      executionTimeMs: Date.now() - started,
      pageState: classification.state,
      url: snapshot.url
    };

    logger.debug(`Inspected intent "${options.intent}": ${inspected.length} candidates, winner: ${winner?.elementId || 'none'}`);

    return data;
  }

  private toInspected(
    candidate: ScoredCandidate,
    rank: number,
    allCandidates: ScoredCandidate[]
  ): InspectedCandidate {
    const element = candidate.elementSnapshot;
    const why = this.buildWhy(candidate);
    const whyNot = this.buildWhyNot(candidate, allCandidates);

    return {
      elementId: candidate.elementId,
      selector: candidate.selector,
      text: element?.text || '',
      ariaLabel: element?.ariaLabel || '',
      ariaRole: element?.ariaRole || '',
      visible: element?.visible ?? false,
      enabled: element?.enabled ?? false,
      scores: candidate.scores,
      totalScore: candidate.confidence,
      rank,
      why,
      whyNot,
      elementSnapshot: element
    };
  }

  private buildWhy(candidate: ScoredCandidate): string[] {
    const reasons: string[] = [];
    const scores = candidate.scores;

    if (scores.text > 0.5) reasons.push(`Strong text match (${scores.text.toFixed(2)})`);
    if (scores.aria > 0.5) reasons.push(`Strong aria-label match (${scores.aria.toFixed(2)})`);
    if (scores.role > 0.5) reasons.push(`Role matches expected (${scores.role.toFixed(2)})`);
    if (scores.selector > 0.5) reasons.push(`Known selector matched (${scores.selector.toFixed(2)})`);
    if (scores.position > 0.5) reasons.push(`Favorable position (${scores.position.toFixed(2)})`);
    if (scores.history > 0.5) reasons.push(`Historical success (${scores.history.toFixed(2)})`);
    if (scores.visual > 0.5) reasons.push(`Visual prominence (${scores.visual.toFixed(2)})`);

    if (reasons.length === 0) {
      reasons.push('Base confidence only');
    }

    return reasons;
  }

  private buildWhyNot(candidate: ScoredCandidate, allCandidates: ScoredCandidate[]): string[] {
    const whyNot: string[] = [];
    const scores = candidate.scores;

    if (scores.text < 0.3) whyNot.push('Weak text signal');
    if (scores.aria < 0.3) whyNot.push('Weak aria-label signal');
    if (scores.role < 0.3) whyNot.push('Unexpected role');
    if (scores.visual < 0.3) whyNot.push('Not visually prominent');

    const better = allCandidates.filter(c => c.confidence > candidate.confidence);
    if (better.length > 0) {
      whyNot.push(`Outranked by ${better.length} candidate(s)`);
    }

    return whyNot;
  }

  private createEmptyMemory(): SessionMemory {
    return {
      sessionId: 'inspection',
      platform: 'unknown',
      startedAt: Date.now(),
      currentGoal: null,
      actionHistory: [],
      stateHistory: [],
      decisions: [],
      knownElements: new Map(),
      failedIntents: new Map(),
      jobContext: null,
      currentSnapshotId: null
    };
  }
}

export function inspectIntent(options: InspectionOptions): Promise<InspectionData> {
  return new Inspector().inspect(options);
}