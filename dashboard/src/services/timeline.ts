import type { RunSession, TimelineEntry } from '@/src/shared/types';
import type { DashboardRunsReply, DashboardTimelineReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

export async function getTimeline(): Promise<TimelineEntry[]> {
  try {
    const reply = await sendMessage<DashboardTimelineReply>({ type: DashboardMsg.GetTimeline });
    return reply.ok ? reply.entries : [];
  } catch {
    return [];
  }
}

export async function getRuns(): Promise<RunSession[]> {
  try {
    const reply = await sendMessage<DashboardRunsReply>({ type: DashboardMsg.GetRuns });
    return reply.ok ? reply.runs : [];
  } catch {
    return [];
  }
}
