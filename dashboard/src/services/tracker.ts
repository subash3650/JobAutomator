import type { ApplicationRecord } from '@/src/shared/types';
import type { DashboardTrackerReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

export async function getTracker(): Promise<ApplicationRecord[]> {
  try {
    const reply = await sendMessage<DashboardTrackerReply>({ type: DashboardMsg.GetTracker });
    return reply.ok ? reply.records : [];
  } catch {
    return [];
  }
}
