export interface ScoredCandidate {
  elementId: string;
  intent: string;
  confidence: number;
  scores: CandidateScores;
  selector: string;
  reason: string;
  alternativeSelectors: string[];
  elementSnapshot: ElementSnapshot | null;
}

export interface CandidateScores {
  text: number;
  aria: number;
  role: number;
  selector: number;
  position: number;
  history: number;
  visual: number;
  semantic: number;
  container: number;
  ordinal: number;
}

export interface CandidateFeatures {
  textScore: number;
  ariaScore: number;
  roleScore: number;
  selectorScore: number;
  positionScore: number;
  historyScore: number;
  visualScore: number;
  semanticScore: number;
  containerScore: number;
  ordinalScore: number;
}

export interface IntentDefinition {
  name: string;
  category: string;
  synonyms: string[];
  ariaPatterns: string[];
  typicalRoles: string[];
  positionHints: PositionHints;
  weights: CandidateScores;
  selectors: string[];
  visualPatterns?: VisualPattern[];
  subIntents?: Record<string, Partial<IntentDefinition>>;
}

export interface PositionHints {
  area?: string;
  modalFooter?: boolean;
  modalHeader?: boolean;
  aboveFold?: boolean;
  nearHeading?: string;
  relativeTo?: string;
}

export interface VisualPattern {
  property: 'backgroundColor' | 'color' | 'fontWeight' | 'borderColor';
  expectedValue: string;
  weight: number;
}

export interface RankedCandidates {
  intent: string;
  candidates: ScoredCandidate[];
  winner: ScoredCandidate | null;
  timestamp: number;
}

import type { ElementSnapshot } from './Snapshot';