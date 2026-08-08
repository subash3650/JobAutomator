import { KEYS } from '@/src/shared/keys';

export interface VaultEntry {
  question: string;
  answer: string | boolean | number;
  embedding: number[];
  type: 'text' | 'boolean' | 'number';
}

export async function getVault(): Promise<VaultEntry[]> {
  if (typeof browser === 'undefined') return [];
  const result = await browser.storage.local.get(KEYS.vault);
  return (result[KEYS.vault] as VaultEntry[]) || [];
}

export async function saveToVault(entry: VaultEntry): Promise<void> {
  const vault = await getVault();
  // Check if we already have this exact question
  const existingIndex = vault.findIndex(e => e.question === entry.question);
  if (existingIndex >= 0) {
    vault[existingIndex] = entry;
  } else {
    vault.push(entry);
  }
  await browser.storage.local.set({ [KEYS.vault]: vault });
}

/**
 * Save a user-provided answer immediately (no blocking on embedding).
 * The embedding is computed asynchronously in the background so the
 * application can resume without waiting for model load.
 */
export async function learnAnswer(label: string, answer: string): Promise<void> {
  // 1. Save immediately with an empty embedding so the answer is persisted
  await saveToVault({
    question: label,
    answer,
    embedding: [],
    type: 'text',
  });

  // 2. Compute embedding in the background (non-blocking)
  void (async () => {
    try {
      const { getEmbedding } = await import('@/src/core/ai/embeddings');
      const embedding = await getEmbedding(label);
      // Re-save with the computed embedding
      await saveToVault({
        question: label,
        answer,
        embedding,
        type: 'text',
      });
    } catch (err) {
      console.error('[Vault] Background embedding failed for:', label, err);
    }
  })();
}
