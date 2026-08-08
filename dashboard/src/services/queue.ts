import type { QueueItem } from '@/src/shared/types';
import type { DashboardQueueReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

export async function getQueue(): Promise<QueueItem[]> {
  try {
    const reply = await sendMessage<DashboardQueueReply>({ type: DashboardMsg.GetQueue });
    return reply.ok ? reply.items : [];
  } catch {
    return [];
  }
}
