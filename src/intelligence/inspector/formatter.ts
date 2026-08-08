import type { InspectionData, InspectedCandidate, InspectionFormatter } from '../models/Inspection';
import type { CandidateScores } from '../models/Candidate';

const SCORE_LABELS: Array<{ key: keyof CandidateScores; label: string }> = [
  { key: 'text', label: 'text' },
  { key: 'aria', label: 'aria' },
  { key: 'role', label: 'role' },
  { key: 'selector', label: 'selector' },
  { key: 'position', label: 'position' },
  { key: 'history', label: 'history' },
  { key: 'visual', label: 'visual' },
  { key: 'semantic', label: 'semantic' },
  { key: 'container', label: 'container' },
  { key: 'ordinal', label: 'ordinal' }
];

export class InspectionFormatterImpl implements InspectionFormatter {
  formatText(data: InspectionData): string {
    const lines: string[] = [];
    lines.push(`Inspection: "${data.intent}"`);
    lines.push(`State: ${data.pageState} | URL: ${data.url}`);
    lines.push(`Snapshot: ${data.snapshotId} | Time: ${data.executionTimeMs}ms`);
    lines.push('');

    if (data.winner) {
      lines.push(`Winner (#${data.winner.rank}): ${data.winner.selector}`);
      lines.push(`  Text: "${data.winner.text}" | Aria: "${data.winner.ariaLabel}" | Role: ${data.winner.ariaRole}`);
      lines.push(`  Score: ${data.winner.totalScore.toFixed(3)}`);
      lines.push(`  Why: ${data.winner.why.join('; ')}`);
      if (data.winner.whyNot.length > 0) {
        lines.push(`  Why not: ${data.winner.whyNot.join('; ')}`);
      }
    } else {
      lines.push('No winner found');
    }

    lines.push('');
    lines.push('Candidates:');
    for (const candidate of data.candidates) {
      lines.push(`  #${candidate.rank} [${candidate.totalScore.toFixed(3)}] ${candidate.selector}`);
      lines.push(`      ${this.formatScoreRow(candidate.scores)}`);
    }

    lines.push('');
    lines.push(`Reasoning: ${data.reasoning}`);

    return lines.join('\n');
  }

  formatJson(data: InspectionData): object {
    return {
      intent: data.intent,
      timestamp: data.timestamp,
      snapshotId: data.snapshotId,
      pageState: data.pageState,
      url: data.url,
      executionTimeMs: data.executionTimeMs,
      reasoning: data.reasoning,
      winner: data.winner ? this.formatCandidateJson(data.winner) : null,
      candidates: data.candidates.map(c => this.formatCandidateJson(c))
    };
  }

  formatConsole(data: InspectionData): string {
    const lines: string[] = [];
    lines.push(`%c[Inspection] "${data.intent}"`, 'color: #4CAF50; font-weight: bold;');
    lines.push(`State: ${data.pageState} | Winner: ${data.winner ? data.winner.selector : 'none'} (${data.winner?.totalScore.toFixed(3) || 'N/A'})`);

    for (const candidate of data.candidates.slice(0, 5)) {
      const color = candidate.rank === 1 ? 'color: #4CAF50;' : 'color: #888;';
      lines.push(`%c  #${candidate.rank} [${candidate.totalScore.toFixed(3)}] ${candidate.selector}`, color);
    }

    return lines.join('\n');
  }

  private formatCandidateJson(candidate: InspectedCandidate): object {
    return {
      elementId: candidate.elementId,
      selector: candidate.selector,
      text: candidate.text,
      ariaLabel: candidate.ariaLabel,
      ariaRole: candidate.ariaRole,
      visible: candidate.visible,
      enabled: candidate.enabled,
      totalScore: candidate.totalScore,
      rank: candidate.rank,
      scores: candidate.scores,
      why: candidate.why,
      whyNot: candidate.whyNot
    };
  }

  private formatScoreRow(scores: CandidateScores): string {
    return SCORE_LABELS
      .map(({ key, label }) => `${label}=${scores[key].toFixed(2)}`)
      .join(' ');
  }
}

export function formatInspection(data: InspectionData): string {
  return new InspectionFormatterImpl().formatText(data);
}

export function formatInspectionJson(data: InspectionData): object {
  return new InspectionFormatterImpl().formatJson(data);
}

export function formatInspectionConsole(data: InspectionData): string {
  return new InspectionFormatterImpl().formatConsole(data);
}