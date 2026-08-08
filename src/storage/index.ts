import type {
  AgentConfig,
  AppConfig,
  ApplicationRecord,
  BrowserState,
  Profile,
  QueueItem,
  ResumeMeta,
  Templates,
} from '@/src/shared/types';
import { DEFAULT_AGENT_CONFIG, DEFAULT_CONFIG, DEFAULT_PROFILE, DEFAULT_TEMPLATES } from '@/src/shared/constants';
import { KEYS } from '@/src/shared/keys';
import type { KVStore } from '@/src/agent/types';

export { KEYS };

async function getStored<T>(key: string): Promise<T | undefined> {
  const result = await browser.storage.local.get(key);
  return result[key] as T | undefined;
}

async function setStored(key: string, value: unknown): Promise<void> {
  await browser.storage.local.set({ [key]: value });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function loadProfile(): Promise<Profile> {
  const raw = await getStored<Profile>(KEYS.profile);
  return isRecord(raw) ? { ...DEFAULT_PROFILE, ...raw } : DEFAULT_PROFILE;
}

export async function saveProfile(profile: Profile): Promise<void> {
  await setStored(KEYS.profile, profile);
}

export async function loadTemplates(): Promise<Templates> {
  const raw = await getStored<Templates>(KEYS.templates);
  return isRecord(raw) ? { ...DEFAULT_TEMPLATES, ...raw } : DEFAULT_TEMPLATES;
}

export async function saveTemplates(templates: Templates): Promise<void> {
  await setStored(KEYS.templates, templates);
}

export async function loadConfig(): Promise<AppConfig> {
  const raw = await getStored<AppConfig>(KEYS.config);
  return isRecord(raw) ? { ...DEFAULT_CONFIG, ...raw } : DEFAULT_CONFIG;
}

export async function saveConfig(config: AppConfig): Promise<void> {
  await setStored(KEYS.config, config);
}

export async function loadResumeMeta(): Promise<ResumeMeta | null> {
  const raw = await getStored<ResumeMeta>(KEYS.resumeMeta);
  return isRecord(raw) ? (raw as ResumeMeta) : null;
}

export async function saveResumeMeta(meta: ResumeMeta): Promise<void> {
  await setStored(KEYS.resumeMeta, meta);
}

export async function loadApplications(): Promise<ApplicationRecord[]> {
  const raw = await getStored<unknown[]>(KEYS.tracker);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord) as unknown as ApplicationRecord[];
}

export async function saveApplications(records: ApplicationRecord[]): Promise<void> {
  await setStored(KEYS.tracker, records);
}

export async function loadAgentState(): Promise<BrowserState | null> {
  const raw = await getStored<BrowserState>(KEYS.agentState);
  return isRecord(raw) ? (raw as BrowserState) : null;
}

export async function saveAgentState(state: BrowserState): Promise<void> {
  await setStored(KEYS.agentState, state);
}

export async function loadAgentQueue(): Promise<QueueItem[]> {
  const raw = await getStored<unknown[]>(KEYS.agentQueue);
  return Array.isArray(raw) ? (raw.filter(isRecord) as unknown as QueueItem[]) : [];
}

export async function saveAgentQueue(items: QueueItem[]): Promise<void> {
  await setStored(KEYS.agentQueue, items);
}

function mergeAgentConfig(defaults: AgentConfig, raw: AgentConfig): AgentConfig {
  return {
    search: { ...defaults.search, ...(raw.search ?? {}) },
    decisions: { ...defaults.decisions, ...(raw.decisions ?? {}) },
    behavior: {
      ...defaults.behavior,
      ...(raw.behavior ?? {}),
      retryPolicy: { ...defaults.behavior.retryPolicy, ...(raw.behavior?.retryPolicy ?? {}) },
    },
  };
}

export async function loadAgentConfig(): Promise<AgentConfig> {
  const raw = await getStored<AgentConfig>(KEYS.agentConfig);
  return isRecord(raw) ? mergeAgentConfig(DEFAULT_AGENT_CONFIG, raw as AgentConfig) : DEFAULT_AGENT_CONFIG;
}

export async function saveAgentConfig(config: AgentConfig): Promise<void> {
  await setStored(KEYS.agentConfig, config);
}

export const localStorageKV: KVStore = {
  get: <T>(key: string): Promise<T | undefined> => getStored<T>(key),
  set: (key: string, value: unknown): Promise<void> => setStored(key, value),
};

export function storageAvailable(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}
