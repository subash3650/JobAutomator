import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SessionLoggerManager, sessionLogger } from './session-logger';

// Mock storage
const storageStore: Record<string, any> = {};

(globalThis as any).browser = {
  storage: {
    local: {
      get: vi.fn(async (key: string | string[]) => {
        if (Array.isArray(key)) {
          const res: Record<string, any> = {};
          for (const k of key) res[k] = storageStore[k];
          return res;
        }
        return { [key as string]: storageStore[key as string] };
      }),
      set: vi.fn(async (obj: Record<string, any>) => {
        Object.assign(storageStore, obj);
      }),
      remove: vi.fn(async (key: string) => {
        delete storageStore[key];
      }),
    },
  },
};

describe('SessionLoggerManager', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    for (const key of Object.keys(storageStore)) {
      delete storageStore[key];
    }
    await sessionLogger.clearSession();
  });

  it('starts a new session with an ordered sequence counter starting at 0/1', async () => {
    const sessionId = await sessionLogger.startNewSession('test_session_100');
    expect(sessionId).toBe('test_session_100');

    const logs = await sessionLogger.getSessionLogs();
    expect(logs.length).toBe(1);
    expect(logs[0]!.event).toBe('SESSION_STARTED');
    expect(logs[0]!.sequence).toBe(1);
    expect(logs[0]!.sessionId).toBe('test_session_100');
  });

  it('maintains strict monotonic sequence ordering across multiple event logs', async () => {
    await sessionLogger.startNewSession('test_session_seq');
    
    await sessionLogger.logEvent({ source: 'content', level: 'info', event: 'NAVIGATION' });
    await sessionLogger.logEvent({ source: 'state-machine', level: 'info', event: 'STEP_1' });
    await sessionLogger.logEvent({ source: 'autofill', level: 'info', event: 'FIELD_FILLED' });
    await sessionLogger.logEvent({ source: 'ai', level: 'info', event: 'DECISION' });

    const logs = await sessionLogger.getSessionLogs();
    expect(logs.length).toBe(5); // 1 SESSION_STARTED + 4 events

    const sequences = logs.map((l) => l.sequence);
    expect(sequences).toEqual([1, 2, 3, 4, 5]);
  });

  it('does NOT automatically truncate logs even when logging over 500 events', async () => {
    await sessionLogger.startNewSession('test_session_large');

    for (let i = 0; i < 550; i++) {
      await sessionLogger.logEvent({ source: 'content', level: 'info', event: `EVENT_${i}` });
    }

    const logs = await sessionLogger.getSessionLogs();
    expect(logs.length).toBe(551); // 1 SESSION_STARTED + 550 events
  });

  it('survives content-script reloads by retrieving existing session ID and sequence from storage', async () => {
    await sessionLogger.startNewSession('persistent_session_xyz');
    await sessionLogger.logEvent({ source: 'content', level: 'info', event: 'PAGE_LOAD_1' });

    // Simulate fresh content script instantiation (new manager instance)
    const newManager = new SessionLoggerManager();
    const currentId = await newManager.getOrCreateSessionId();
    expect(currentId).toBe('persistent_session_xyz');

    await newManager.logEvent({ source: 'content', level: 'info', event: 'PAGE_LOAD_2' });

    const logs = await newManager.getSessionLogs();
    expect(logs.length).toBe(3); // STARTED + LOAD_1 + LOAD_2
    expect(logs[2]!.sequence).toBe(3);
    expect(logs[2]!.event).toBe('PAGE_LOAD_2');
  });

  it('exports formatted text matching the requested block structure', async () => {
    await sessionLogger.startNewSession('test_text_export');
    await sessionLogger.logEvent({
      source: 'ai',
      level: 'info',
      event: 'OBSERVATION',
      url: 'https://linkedin.com/jobs/view/12345',
      data: { PAGE: 'EASY_APPLY', FIELDS: 8 },
    });

    const text = await sessionLogger.formatLogsAsText();
    expect(text).toContain('[AI] OBSERVATION');
    expect(text).toContain('URL: https://linkedin.com/jobs/view/12345');
    expect(text).toContain('PAGE: EASY_APPLY');
    expect(text).toContain('FIELDS: 8');
  });

  it('only clears logs when clearSession() is explicitly invoked', async () => {
    await sessionLogger.startNewSession('test_clear');
    await sessionLogger.logEvent({ source: 'content', level: 'info', event: 'DO_NOT_DELETE' });

    let logs = await sessionLogger.getSessionLogs();
    expect(logs.length).toBe(2);

    await sessionLogger.clearSession();
    logs = await sessionLogger.getSessionLogs();
    expect(logs.length).toBe(0);
  });
});
