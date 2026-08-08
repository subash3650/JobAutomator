import type { AgentConfig, AppConfig, Profile, ResumeMeta, Templates } from '@/src/shared/types';
import type { FeatureFlags } from '@/src/core/config';
import type { DashboardSaveReply, DashboardValueReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

async function getValue<T>(type: string): Promise<T | null> {
  try {
    const reply = await sendMessage<DashboardValueReply<T>>({ type });
    return reply.ok ? reply.value : null;
  } catch {
    return null;
  }
}

async function saveValue(type: string, value: unknown): Promise<boolean> {
  try {
    const reply = await sendMessage<DashboardSaveReply>({ type, value });
    return reply.ok;
  } catch {
    return false;
  }
}

export const loadProfile = (): Promise<Profile | null> => getValue<Profile>(DashboardMsg.GetProfile);
export const loadTemplates = (): Promise<Templates | null> => getValue<Templates>(DashboardMsg.GetTemplates);
export const loadResumeMeta = (): Promise<ResumeMeta | null> => getValue<ResumeMeta>(DashboardMsg.GetResumeMeta);
export const loadConfig = (): Promise<AppConfig | null> => getValue<AppConfig>(DashboardMsg.GetConfig);
export const loadAgentConfig = (): Promise<AgentConfig | null> => getValue<AgentConfig>(DashboardMsg.GetAgentConfig);
export const loadFeatureFlags = (): Promise<FeatureFlags | null> => getValue<FeatureFlags>(DashboardMsg.GetFeatureFlags);

export const saveProfile = (value: Profile): Promise<boolean> => saveValue(DashboardMsg.SaveProfile, value);
export const saveTemplates = (value: Templates): Promise<boolean> => saveValue(DashboardMsg.SaveTemplates, value);
export const saveConfig = (value: AppConfig): Promise<boolean> => saveValue(DashboardMsg.SaveConfig, value);
export const saveAgentConfig = (value: AgentConfig): Promise<boolean> => saveValue(DashboardMsg.SaveAgentConfig, value);
export const saveFeatureFlags = (value: FeatureFlags): Promise<boolean> => saveValue(DashboardMsg.SetFeatureFlags, value);
