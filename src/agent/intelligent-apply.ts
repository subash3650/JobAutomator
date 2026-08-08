import { runCoreStateMachine } from '@/src/core/state-machine/engine';
import { getPlatformAdapterForUrl } from '@/src/adapters/platform-adapter-registry';
import type { AgentApplyResult, AppConfig, Profile, Templates, ResumeFile, AgentStage, AutofillProgress } from '@/src/shared/types';
import { logger } from '@/src/intelligence/utils/logging';

export interface IntelligentApplyOptions {
  config: AppConfig;
  profile: Profile;
  templates: Templates;
  resumeFile: ResumeFile | null;
  onStatusUpdate: (status: AgentStage) => void;
  onProgress?: (progress: AutofillProgress) => void;
}

export async function runIntelligentApplyLoop(
  jobUrl: string,
  options: IntelligentApplyOptions
): Promise<AgentApplyResult> {
  logger.info(`[Intelligent Loop] Initializing Core State Machine for URL: ${jobUrl}`);
  
  const adapter = getPlatformAdapterForUrl(jobUrl);
  
  return runCoreStateMachine(jobUrl, {
    config: options.config,
    profile: options.profile,
    templates: options.templates,
    resumeFile: options.resumeFile,
    adapter,
    onStatusUpdate: (status) => options.onStatusUpdate(status as AgentStage),
    onProgress: options.onProgress,
  });
}

