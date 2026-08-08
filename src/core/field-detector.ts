import type { DictionaryEntry, DetectedField, FieldType } from '@/src/shared/types';
import { CONTEXT_EXCLUDE_WORDS, OVERRIDE_CONFIDENCE } from '@/src/shared/constants';
import { getEmbedding, computeSimilarity } from '@/src/core/ai/embeddings';
import { getVault } from '@/src/core/ai/vault';
import { elementMap } from '@/src/core/ai/browser-perception';
import type { AIDecision } from '@/src/core/ai/ai-types';

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_\-./\\]/g, ' ')
    .replace(/[():*#]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(optional|required)\b/g, ' ')
    .trim();
}

function escapeId(id: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
}

function extractLabels(el: Element): string[] {
  const labels: string[] = [];
  const add = (value: string | null | undefined): void => {
    if (!value) return;
    const normalized = normalizeText(value);
    if (normalized) labels.push(normalized);
  };

  const id = el.getAttribute('id');
  if (id) {
    const label = document.querySelector(`label[for="${escapeId(id)}"]`);
    add(label?.textContent);
    add(el.closest('label')?.textContent);
  }
  add(el.getAttribute('aria-label'));
  add(el.getAttribute('aria-labelledby') ? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent : undefined);
  add(el.getAttribute('placeholder'));
  add(el.getAttribute('data-label'));
  add(el.getAttribute('name'));
  add(el.getAttribute('id'));
  add(el.getAttribute('title'));

  const fieldset = el.closest('fieldset');
  add(fieldset?.querySelector('legend')?.textContent);

  return labels;
}

function rawLabelText(el: Element): string {
  const id = el.getAttribute('id');
  const forLabel = id ? document.querySelector(`label[for="${escapeId(id)}"]`) : null;
  return (
    el.closest('label')?.textContent ??
    forLabel?.textContent ??
    el.getAttribute('aria-label') ??
    el.getAttribute('placeholder') ??
    ''
  );
}

function isControlKind(el: Element): 'input' | 'textarea' | 'select' | 'file' | 'checkbox' | 'radio' | 'other' {
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el instanceof HTMLSelectElement) return 'select';
  if (el instanceof HTMLInputElement) {
    if (el.type === 'file') return 'file';
    if (el.type === 'checkbox') return 'checkbox';
    if (el.type === 'radio') return 'radio';
  }
  return 'input';
}

interface MatchResult {
  type: FieldType;
  confidence: number;
}

function scoreAgainstLabel(label: string, alias: string): number {
  if (label === alias) return 100;
  if (label.startsWith(alias) || label.endsWith(alias) || label.includes(alias)) {
    if (alias.length >= 10) return 94;
    if (alias.length >= 6) return 90;
    if (alias.length >= 4) return 85;
    return 80;
  }
  return 0;
}

function containsExcludeContext(label: string): boolean {
  return CONTEXT_EXCLUDE_WORDS.some((word) => label.includes(word));
}

function bestMatch(labels: string[], dictionary: DictionaryEntry[]): MatchResult | null {
  let best: MatchResult | null = null;
  for (const label of labels) {
    for (const entry of dictionary) {
      for (const alias of entry.aliases) {
        const score = scoreAgainstLabel(label, alias);
        if (score > 0 && (!best || score > best.confidence)) {
          best = { type: entry.type, confidence: score };
        }
      }
    }
  }
  return best;
}

export async function detectField(
  el: Element,
  dictionary: DictionaryEntry[],
  overrides?: Record<string, FieldType>,
): Promise<DetectedField> {
  const kind = isControlKind(el);
  const labels = extractLabels(el);
  const primaryLabel = labels[0] ?? normalizeText(el.getAttribute('name') ?? el.getAttribute('id') ?? '');

  let type: FieldType = 'unknown';
  let confidence = 0;
  let vaultAnswer: string | undefined = undefined;

  if (overrides) {
    for (const [signature, overrideType] of Object.entries(overrides)) {
      if (labels.includes(signature)) {
        type = overrideType;
        confidence = OVERRIDE_CONFIDENCE;
        break;
      }
    }
  }

  if (type === 'unknown') {
    const match = bestMatch(labels, dictionary);
    if (match) {
      type = match.type;
      confidence = match.confidence;
    }
  }

  if (kind === 'file') {
    if (type !== 'resume') {
      type = 'resume';
      confidence = Math.max(confidence, 80);
    }
  } else if (kind === 'checkbox') {
    if (type === 'unknown') type = 'consent';
  } else if (kind === 'radio') {
    if (type === 'unknown') type = 'consent';
  } else if (kind === 'textarea') {
    if (type === 'unknown' && labels.length > 0) {
      type = 'question';
      confidence = 72;
    }
  }

  if (confidence > 0 && containsExcludeContext(labels.join(' '))) {
    confidence = Math.min(confidence, Math.round(confidence * 0.5));
  }

  const vault = await getVault();
  if (vault.length > 0 && primaryLabel) {
    const normPrimary = normalizeText(primaryLabel);
    
    // 1. Exact match (case insensitive)
    let match = vault.find(e => e.question.trim().toLowerCase() === primaryLabel.trim().toLowerCase());
    
    // 2. Normalized match
    if (!match) {
      match = vault.find(e => normalizeText(e.question) === normPrimary);
    }
    
    // 3. Alias match (shared dictionary type)
    if (!match) {
      const fieldMatch = bestMatch(labels, dictionary);
      if (fieldMatch) {
        match = vault.find(e => {
          const vaultLabels = [normalizeText(e.question)];
          const vaultMatch = bestMatch(vaultLabels, dictionary);
          return vaultMatch && vaultMatch.type === fieldMatch.type;
        });
      }
    }
    
    if (match) {
      if (type === 'unknown') {
        type = 'question';
      }
      confidence = 100;
      vaultAnswer = String(match.answer);
    } else {
      // 4. Embedding similarity fallback
      try {
        const queryEmbedding = await getEmbedding(primaryLabel);
        let bestScore = 0;
        let bestEntry: any = null;
        for (const entry of vault) {
          if (entry.embedding && entry.embedding.length > 0) {
            const score = computeSimilarity(queryEmbedding, entry.embedding);
            if (score > bestScore) {
              bestScore = score;
              bestEntry = entry;
            }
          }
        }
        if (bestScore > 0.85 && bestEntry) {
          if (type === 'unknown') {
            type = 'question';
          }
          confidence = bestScore * 100;
          vaultAnswer = String(bestEntry.answer);
        }
      } catch (err) {
        console.error('Semantic AI fallback failed:', err);
      }
    }
  }

  if (type === 'unknown') {
    confidence = 0;
  }

  const rawLabel = rawLabelText(el);
  const required =
    el.hasAttribute('required') ||
    el.getAttribute('aria-required') === 'true' ||
    /\*/.test(rawLabel) ||
    /required/i.test(rawLabel);

  return {
    element: el,
    type,
    confidence,
    label: primaryLabel || normalizeText(el.tagName),
    required,
    fillable:
      kind === 'input' ||
      kind === 'textarea' ||
      kind === 'select' ||
      kind === 'checkbox' ||
      kind === 'radio' ||
      kind === 'file',
    status: 'unfilled',
    vaultAnswer,
  };
}

export async function detectFields(
  controls: Element[],
  dictionary: DictionaryEntry[],
  overrides?: Record<string, FieldType>,
): Promise<DetectedField[]> {
  const results: DetectedField[] = [];
  for (const el of controls) {
    results.push(await detectField(el, dictionary, overrides));
  }
  return results;
}

export async function mergeAndDetect(
  controls: Element[],
  dictionary: DictionaryEntry[],
  overrides?: Record<string, FieldType>,
): Promise<DetectedField[]> {
  return detectFields(controls, dictionary, overrides);
}

export async function mapFieldsWithAi(
  controls: Element[],
  decision: AIDecision,
  dictionary: DictionaryEntry[],
  overrides?: Record<string, FieldType>
): Promise<DetectedField[]> {
  const fields: DetectedField[] = [];
  
  for (const el of controls) {
    let aiField: any = undefined;
    for (const [id, element] of elementMap.entries()) {
      if (element === el) {
        aiField = decision.fields.find(f => f.id === id);
        break;
      }
    }

    if (aiField) {
      const labels = extractLabels(el);
      const primaryLabel = labels[0] ?? normalizeText(el.getAttribute('name') ?? el.getAttribute('id') ?? '');
      const rawLabel = rawLabelText(el);
      const required =
        el.hasAttribute('required') ||
        el.getAttribute('aria-required') === 'true' ||
        /\*/.test(rawLabel) ||
        /required/i.test(rawLabel);

      let vaultAnswer: string | undefined = undefined;
      const vault = await getVault();
      if (vault.length > 0 && primaryLabel) {
        const normPrimary = normalizeText(primaryLabel);
        let match = vault.find(e => e.question.trim().toLowerCase() === primaryLabel.trim().toLowerCase());
        if (!match) {
          match = vault.find(e => normalizeText(e.question) === normPrimary);
        }
        if (match) {
          vaultAnswer = String(match.answer);
        }
      }

      fields.push({
        element: el,
        type: aiField.semanticType as FieldType,
        confidence: aiField.confidence * 100,
        label: primaryLabel || aiField.label || normalizeText(el.tagName),
        required,
        fillable: true,
        status: 'unfilled',
        vaultAnswer,
      });
    } else {
      fields.push(await detectField(el, dictionary, overrides));
    }
  }

  return fields;
}

