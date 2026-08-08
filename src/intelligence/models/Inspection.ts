export interface InspectionData {
  intent: string;
  timestamp: number;
  snapshotId: string;
  candidates: InspectedCandidate[];
  winner: InspectedCandidate | null;
  reasoning: string;
  executionTimeMs: number;
  pageState: PageState;
  url: string;
}

export interface InspectedCandidate {
  elementId: string;
  selector: string;
  text: string;
  ariaLabel: string;
  ariaRole: string;
  visible: boolean;
  enabled: boolean;
  scores: CandidateScores;
  totalScore: number;
  rank: number;
  why: string[];
  whyNot: string[];
  elementSnapshot: ElementSnapshot | null;
}

export interface InspectionOptions {
  intent: string;
  maxCandidates?: number;
  includeHidden?: boolean;
  minScore?: number;
}

export interface InspectionFormatter {
  formatText(data: InspectionData): string;
  formatJson(data: InspectionData): object;
  formatConsole(data: InspectionData): string;
}

import type { PageState } from './State';
import type { CandidateScores } from './Candidate';
import type { ElementSnapshot } from './Snapshot';