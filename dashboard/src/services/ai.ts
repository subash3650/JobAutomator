import type { LogEntry } from '@/src/shared/types';
import type { AiDecisionRecord } from '@/dashboard/src/types';

const INTENT_LINE = /^\s*Intent:\s*(.+)$/;
const GOAL_LINE = /^\s*Goal:\s*(.+)$/;
const STATE_LINE = /^\s*State:\s*(.+)$/;
const CANDIDATES_LINE = /^\s*Candidates:\s*(\d+)$/;
const KNOWLEDGE_LINE2 = /^\s*Knowledge:\s*(.+)$/;
const DOM_LINE = /^\s*DOM:\s*(.+)$/;
const TOP_LINE = /^\s*Top Candidate$/;
const TEXT_LINE = /^\s*Text:\s*(.*)$/;
const CONFIDENCE_LINE = /^\s*Confidence:\s*([\d.]+)/;
const REASON_LINE = /^\s*Reason:\s*(.+)$/;
const DECISION_LINE = /^\s*Decision:\s*(.+)$/;
const FALLBACK_LINE = /^\s*Fallback:\s*(.+)$/;
const EXECUTION_LINE = /^\s*Execution:\s*([\d.]+)ms/;
const KNOWLEDGE_LOADED_LINE = /^\s*Knowledge Loaded$/;

export function parseIntelligenceEntry(entry: LogEntry): AiDecisionRecord | null {
  if (!entry.message.includes('[Intelligence]')) return null;
  const lines = entry.message.split('\n');
  if (!lines.some((l) => INTENT_LINE.test(l))) return null;

  let intent: string | null = null;
  let goal: string | null = null;
  let state: string | null = null;
  let candidates = 0;
  let inTop = false;
  let topText: string | null = null;
  let topConfidence: number | null = null;
  let reason: string | null = null;
  let decision: AiDecisionRecord['decision'] | null = null;
  let fallbackReason: string | null = null;
  let executionTimeMs: number | null = null;
  let knowledgeLoaded = false;
  let knowledge: string[] = [];
  let domSignature: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const intentMatch = line.match(INTENT_LINE);
    if (intentMatch && intentMatch[1]) {
      intent = intentMatch[1];
      continue;
    }
    const goalMatch = line.match(GOAL_LINE);
    if (goalMatch && goalMatch[1]) {
      goal = goalMatch[1].trim();
      continue;
    }
    const stateMatch = line.match(STATE_LINE);
    if (stateMatch && stateMatch[1]) {
      state = stateMatch[1].trim();
      continue;
    }
    const candMatch = line.match(CANDIDATES_LINE);
    if (candMatch && candMatch[1]) {
      candidates = Number.parseInt(candMatch[1], 10);
      continue;
    }
    const knowledgeMatch = line.match(KNOWLEDGE_LINE2);
    if (knowledgeMatch && knowledgeMatch[1]) {
      knowledge = knowledgeMatch[1].split(',').map((k) => k.trim()).filter(Boolean);
      continue;
    }
    const domMatch = line.match(DOM_LINE);
    if (domMatch && domMatch[1]) {
      domSignature = domMatch[1].trim();
      continue;
    }
    if (TOP_LINE.test(line)) {
      inTop = true;
      continue;
    }
    const textMatch = line.match(TEXT_LINE);
    if (inTop && textMatch && textMatch[1]) {
      topText = textMatch[1].trim();
      continue;
    }
    const confMatch = line.match(CONFIDENCE_LINE);
    if (inTop && confMatch && confMatch[1]) {
      topConfidence = Number.parseFloat(confMatch[1]);
      continue;
    }
    const reasonMatch = line.match(REASON_LINE);
    if (inTop && reasonMatch && reasonMatch[1]) {
      reason = reasonMatch[1].trim();
      continue;
    }
    const decisionMatch = line.match(DECISION_LINE);
    if (decisionMatch && decisionMatch[1]) {
      decision = decisionMatch[1].toLowerCase().includes('intelligence') ? 'use-intelligence' : 'fallback';
      continue;
    }
    const fallbackMatch = line.match(FALLBACK_LINE);
    if (fallbackMatch && fallbackMatch[1]) {
      fallbackReason = fallbackMatch[1].trim();
      continue;
    }
    const execMatch = line.match(EXECUTION_LINE);
    if (execMatch && execMatch[1]) {
      executionTimeMs = Number.parseFloat(execMatch[1]);
      continue;
    }
    if (KNOWLEDGE_LOADED_LINE.test(line)) knowledgeLoaded = true;
  }

  if (!intent) return null;

  return {
    ts: entry.ts,
    intent,
    goal,
    state,
    candidates,
    decision: decision ?? 'fallback',
    topText,
    topConfidence,
    reason,
    fallbackReason,
    executionTimeMs,
    knowledgeLoaded,
    knowledge,
    domSignature,
    raw: lines,
  };
}

export function getIntelligenceRecords(entries: LogEntry[]): AiDecisionRecord[] {
  const records: AiDecisionRecord[] = [];
  for (const entry of entries) {
    const record = parseIntelligenceEntry(entry);
    if (record) records.push(record);
  }
  return records.sort((a, b) => b.ts - a.ts);
}
