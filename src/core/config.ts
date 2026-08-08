import { DEFAULT_CONFIG } from '@/src/shared/constants';
import type { AppConfig } from '@/src/shared/types';
import { loadConfig, saveConfig } from '@/src/storage';

export async function getConfig(): Promise<AppConfig> {
  return loadConfig();
}

export async function updateConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  const current = await loadConfig();
  const next = { ...current, ...patch };
  await saveConfig(next);
  return next;
}

export function getDefaultConfig(): AppConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as AppConfig;
}

export interface FeatureFlags {
  useIntelligenceEngine: boolean;
}

const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  useIntelligenceEngine: true,
};

let featureFlags: FeatureFlags = { ...DEFAULT_FEATURE_FLAGS };

export function getFeatureFlags(): FeatureFlags {
  return { ...featureFlags };
}

export function setFeatureFlags(flags: Partial<FeatureFlags>): void {
  featureFlags = { ...featureFlags, ...flags };
}

export function isIntelligenceEngineEnabled(): boolean {
  return featureFlags.useIntelligenceEngine;
}
