import { KEYS } from '@/src/shared/keys';

export interface SessionLogEvent {
  sessionId: string;
  sequence: number;
  timestamp: string;
  source: 'background' | 'content' | 'ai' | 'state-machine' | 'autofill';
  level: 'debug' | 'info' | 'warn' | 'error';
  event: string;
  tabId?: number;
  url?: string;
  data?: unknown;
}

let cachedSessionId: string | null = null;
let cachedSeq = 0;

function canUseStorage(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hours}:${minutes}:${seconds}.${ms}`;
  } catch {
    return isoString;
  }
}

export class SessionLoggerManager {
  private static instance: SessionLoggerManager;

  public static getInstance(): SessionLoggerManager {
    if (!SessionLoggerManager.instance) {
      SessionLoggerManager.instance = new SessionLoggerManager();
    }
    return SessionLoggerManager.instance;
  }

  public async getOrCreateSessionId(customId?: string): Promise<string> {
    if (customId) {
      cachedSessionId = customId;
      if (canUseStorage()) {
        await browser.storage.local.set({ [KEYS.sessionId]: customId });
      }
      return customId;
    }

    if (cachedSessionId) {
      return cachedSessionId;
    }

    if (canUseStorage()) {
      const res = await browser.storage.local.get(KEYS.sessionId);
      if (res[KEYS.sessionId] && typeof res[KEYS.sessionId] === 'string') {
        cachedSessionId = res[KEYS.sessionId] as string;
        return cachedSessionId!;
      }
    }

    cachedSessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    if (canUseStorage()) {
      await browser.storage.local.set({ [KEYS.sessionId]: cachedSessionId });
    }
    return cachedSessionId;
  }

  public async startNewSession(customSessionId?: string): Promise<string> {
    const sessionId = customSessionId || `session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    cachedSessionId = sessionId;
    cachedSeq = 0;

    if (canUseStorage()) {
      await browser.storage.local.set({
        [KEYS.sessionId]: sessionId,
        [KEYS.sessionSeq]: 0,
        [KEYS.sessionLogs]: [],
      });
    }

    await this.logEvent({
      source: 'background',
      level: 'info',
      event: 'SESSION_STARTED',
      data: { sessionId },
    });

    return sessionId;
  }

  public async logEvent(
    entry: Omit<SessionLogEvent, 'sessionId' | 'sequence' | 'timestamp'> & {
      sessionId?: string;
      sequence?: number;
      timestamp?: string;
    }
  ): Promise<SessionLogEvent> {
    const sessionId = entry.sessionId || (await this.getOrCreateSessionId());
    
    // Increment sequence counter atomically relative to storage if available
    let seq = 0;
    if (entry.sequence !== undefined) {
      seq = entry.sequence;
      if (seq > cachedSeq) cachedSeq = seq;
    } else if (canUseStorage()) {
      const res = await browser.storage.local.get([KEYS.sessionSeq]);
      const storedSeq = (res[KEYS.sessionSeq] as number) || cachedSeq || 0;
      seq = storedSeq + 1;
      cachedSeq = seq;
      await browser.storage.local.set({ [KEYS.sessionSeq]: seq });
    } else {
      cachedSeq += 1;
      seq = cachedSeq;
    }

    const fullEvent: SessionLogEvent = {
      sessionId,
      sequence: seq,
      timestamp: entry.timestamp || new Date().toISOString(),
      source: entry.source,
      level: entry.level,
      event: entry.event,
      ...(entry.tabId !== undefined ? { tabId: entry.tabId } : {}),
      ...(entry.url ? { url: entry.url } : {}),
      ...(entry.data !== undefined ? { data: entry.data } : {}),
    };

    if (canUseStorage()) {
      try {
        const res = await browser.storage.local.get(KEYS.sessionLogs);
        const logs = (res[KEYS.sessionLogs] as SessionLogEvent[]) || [];
        logs.push(fullEvent);
        await browser.storage.local.set({ [KEYS.sessionLogs]: logs });
      } catch (err) {
        console.error('[SessionLogger] Failed to write log event to storage', err);
      }
    }

    return fullEvent;
  }

  public async getSessionLogs(): Promise<SessionLogEvent[]> {
    if (canUseStorage()) {
      const res = await browser.storage.local.get(KEYS.sessionLogs);
      return (res[KEYS.sessionLogs] as SessionLogEvent[]) || [];
    }
    return [];
  }

  public async clearSession(): Promise<void> {
    cachedSeq = 0;
    if (canUseStorage()) {
      await browser.storage.local.set({
        [KEYS.sessionLogs]: [],
        [KEYS.sessionSeq]: 0,
      });
    }
    console.log('[SessionLogger] Session logs cleared.');
  }

  public async formatLogsAsText(): Promise<string> {
    const logs = await this.getSessionLogs();
    const lines: string[] = [];

    for (const log of logs) {
      const timeStr = formatTime(log.timestamp);
      const sourceTag = `[${log.source.toUpperCase()}]`;
      lines.push(`[${timeStr}] ${sourceTag} ${log.event}`);

      if (log.url) {
        lines.push(`URL: ${log.url}`);
      }

      if (log.data && typeof log.data === 'object') {
        const d = log.data as Record<string, any>;
        for (const [k, v] of Object.entries(d)) {
          if (v !== undefined && v !== null) {
            const valStr = typeof v === 'object' ? JSON.stringify(v) : String(v);
            lines.push(`${k.toUpperCase()}: ${valStr}`);
          }
        }
      } else if (log.data !== undefined) {
        lines.push(`DATA: ${typeof log.data === 'object' ? JSON.stringify(log.data) : String(log.data)}`);
      }

      lines.push(''); // Blank line separator
    }

    return lines.join('\n').trim();
  }

  public async exportSession(): Promise<void> {
    const logs = await this.getSessionLogs();
    const sessionId = cachedSessionId || 'session';
    const jsonStr = JSON.stringify(logs, null, 2);

    if (typeof document !== 'undefined') {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `session-${sessionId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      console.log(jsonStr);
    }
  }

  public async exportSessionText(): Promise<string> {
    const textContent = await this.formatLogsAsText();
    const sessionId = cachedSessionId || 'session';

    if (typeof document !== 'undefined') {
      const blob = new Blob([textContent], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `session-${sessionId}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }
    return textContent;
  }

  public async copySession(): Promise<string> {
    const textContent = await this.formatLogsAsText();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(textContent);
      console.log('[SessionLogger] Log copied to clipboard.');
    }
    return textContent;
  }
}

export const sessionLogger = SessionLoggerManager.getInstance();
