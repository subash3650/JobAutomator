import type { LogEntry } from '@/src/shared/types';
import type { DashboardLogsReply, DashboardSaveReply } from '@/src/messages/protocol';
import { DashboardMsg } from '@/src/messages/protocol';
import { sendMessage } from '@/dashboard/src/bridge/messaging';

export async function getLogs(): Promise<LogEntry[]> {
  try {
    const reply = await sendMessage<DashboardLogsReply>({ type: DashboardMsg.GetLogs });
    return reply.ok ? reply.entries : [];
  } catch {
    return [];
  }
}

export async function clearLogs(): Promise<void> {
  await sendMessage<DashboardSaveReply>({ type: DashboardMsg.ClearLogs });
}
