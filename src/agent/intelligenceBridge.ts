import { getEngine } from '@/src/intelligence/public-api';
import type { IntentResult } from '@/src/intelligence/models/Decision';
import type { NextActionDecision } from '@/src/intelligence/public-api/engine';
import type { PageState } from '@/src/intelligence/models/State';
import { isIntelligenceEngineEnabled } from '@/src/core/config';
import { logger } from '@/src/intelligence/utils/logging';
import { capturePageSnapshot } from '@/src/intelligence/snapshot/pageSnapshot';

export const INTENT_QUICK_START_FLOW = 'QUICK_START_FLOW';

export interface IntelligenceBridgeResult {
  element: HTMLElement | null;
  confidence: number;
  reasoning: string[];
  usedKnowledge: string[];
  fallback: boolean;
  executionTimeMs: number;
  snapshotId: string;
  timestamp: number;
}

export interface DetectIntentOptions {
  minConfidence?: number;
}

function emptyResult(reasoning: string[] = []): IntelligenceBridgeResult {
  return {
    element: null,
    confidence: 0,
    reasoning,
    usedKnowledge: [],
    fallback: true,
    executionTimeMs: 0,
    snapshotId: '',
    timestamp: Date.now(),
  };
}

function isUsableElement(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.hasAttribute('disabled')) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  return true;
}

export async function detectIntent(
  _doc: Document,
  _url: URL,
  intent: string,
  options: DetectIntentOptions = {},
): Promise<IntelligenceBridgeResult> {
  if (!isIntelligenceEngineEnabled()) {
    return emptyResult(['Intelligence engine disabled']);
  }

  try {
    const result: IntentResult = await getEngine().findIntent(intent, {
      requireVisible: true,
      requireEnabled: true,
    });

    const belowMin =
      options.minConfidence !== undefined && result.confidence < options.minConfidence;

    if (!result.element || !isUsableElement(result.element) || result.fallback || belowMin) {
      logger.warn(
        `[Intelligence] Intent "${intent}" below usable confidence, falling back to legacy`,
        {
          confidence: result.confidence.toFixed(2),
          hasElement: String(!!result.element),
          fallback: String(result.fallback),
        },
      );
      return {
        element: null,
        confidence: result.confidence,
        reasoning: result.reasoning,
        usedKnowledge: result.usedKnowledge,
        fallback: true,
        executionTimeMs: result.executionTimeMs,
        snapshotId: result.snapshotId,
        timestamp: result.timestamp,
      };
    }

    return {
      element: result.element,
      confidence: result.confidence,
      reasoning: result.reasoning,
      usedKnowledge: result.usedKnowledge,
      fallback: false,
      executionTimeMs: result.executionTimeMs,
      snapshotId: result.snapshotId,
      timestamp: result.timestamp,
    };
  } catch (error) {
    logger.error(
      `[Intelligence] Engine error for intent "${intent}", falling back to legacy`,
      {},
      error as Error,
    );
    return emptyResult([
      `Engine error: ${error instanceof Error ? error.message : String(error)}`,
    ]);
  }
}

export function classifyPageState(): { state: PageState; confidence: number } {
  if (!isIntelligenceEngineEnabled()) {
    return { state: 'unknown' as PageState, confidence: 0 };
  }
  const snap = capturePageSnapshot();
  return getEngine().classify(snap);
}

export function decideNextAction(): NextActionDecision | null {
  if (!isIntelligenceEngineEnabled()) {
    return null;
  }
  const snap = capturePageSnapshot();
  return getEngine().decideNextAction(snap);
}
