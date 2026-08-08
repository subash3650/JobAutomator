import type { RuntimeEvent } from '@/src/messages/protocol';
import type { DashboardEventsReply, DashboardSaveReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

export async function getEvents(): Promise<RuntimeEvent[]> {
  try {
    const reply = await sendMessage<DashboardEventsReply>({ type: DashboardMsg.GetEvents });
    return reply.ok ? reply.events : [];
  } catch {
    return [];
  }
}

export async function clearEvents(): Promise<void> {
  await sendMessage<DashboardSaveReply>({ type: DashboardMsg.ClearEvents });
}
