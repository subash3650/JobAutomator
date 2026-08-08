import type { IntentDefinition } from '../models/Candidate';

export type ProviderType = 'rule' | 'llm';

export interface FindResult {
  candidates: Array<{
    elementId: string;
    intent: string;
    confidence: number;
    selector: string;
    reason: string;
  }>;
}

export interface IntelligenceProvider {
  readonly type: ProviderType;
  readonly name: string;

  find(intent: string, context: ProviderContext): FindResult;
  findBest(intent: string, context: ProviderContext): FindResult['candidates'][0] | null;
  getSupportedIntents(): string[];
  isAvailable(): boolean;
}

export interface ProviderContext {
  snapshot: import('../models/Snapshot').PageSnapshot;
  memory: import('../models/Memory').SessionMemory;
  platform: string;
  state: import('../models/State').PageState;
  url: string;
}

export interface ProviderConfig {
  platform: string;
  intents: Record<string, IntentDefinition>;
  [key: string]: unknown;
}

export function isIntelligenceProvider(value: unknown): value is IntelligenceProvider {
  if (!value || typeof value !== 'object') return false;

  const provider = value as IntelligenceProvider;
  return (
    typeof provider.type === 'string' &&
    typeof provider.name === 'string' &&
    typeof provider.find === 'function' &&
    typeof provider.findBest === 'function' &&
    typeof provider.getSupportedIntents === 'function' &&
    typeof provider.isAvailable === 'function'
  );
}

export function validateProvider(provider: IntelligenceProvider): string[] {
  const errors: string[] = [];

  if (!provider.name || provider.name.trim().length === 0) {
    errors.push('Provider must have a non-empty name');
  }

  if (provider.type !== 'rule' && provider.type !== 'llm') {
    errors.push(`Provider type must be "rule" or "llm", got "${provider.type}"`);
  }

  if (typeof provider.find !== 'function') {
    errors.push('Provider must implement find()');
  }

  if (typeof provider.findBest !== 'function') {
    errors.push('Provider must implement findBest()');
  }

  if (typeof provider.getSupportedIntents !== 'function') {
    errors.push('Provider must implement getSupportedIntents()');
  }

  if (typeof provider.isAvailable !== 'function') {
    errors.push('Provider must implement isAvailable()');
  }

  return errors;
}