import { pipeline, cos_sim, env } from '@xenova/transformers';

// Configure transformers.js for browser environment
// Disable local models to fetch from huggingface hub
env.allowLocalModels = false;
// Note: In WXT/Vite extensions, WASM paths might need special handling, but Transformers.js handles it mostly automatically via CDN.

let featureExtractionPipeline: any = null;

export async function getPipeline() {
  if (!featureExtractionPipeline) {
    // all-MiniLM-L6-v2 is a small, fast model for sentence embeddings
    featureExtractionPipeline = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  }
  return featureExtractionPipeline;
}

export async function getEmbedding(text: string): Promise<number[]> {
  const extractor = await getPipeline();
  // Generate embeddings
  const output = await extractor(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
}

export function computeSimilarity(vecA: number[], vecB: number[]): number {
  return cos_sim(vecA, vecB);
}
