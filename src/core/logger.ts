import type { LogEntry, LogLevel } from '@/src/shared/types';
import { KEYS } from '@/src/shared/keys';
import { sessionLogger } from './session-logger';

const RING_CAP = 50000;
const PERSIST_CAP = 50000;

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

let ring: LogEntry[] = [];
let persisted: LogEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function canPersist(): boolean {
  return typeof browser !== 'undefined' && !!browser.storage?.local;
}

function push(level: LogLevel, source: string, message: string): void {
  const entry: LogEntry = { ts: Date.now(), level, source, message };
  ring.push(entry);
  if (ring.length > RING_CAP) ring = ring.slice(ring.length - RING_CAP);
  
  // Forward to persistent session logger
  const mappedSource = (['background', 'content', 'ai', 'state-machine', 'autofill'].includes(source)
    ? source
    : 'background') as 'background' | 'content' | 'ai' | 'state-machine' | 'autofill';
    
  void sessionLogger.logEvent({
    source: mappedSource,
    level,
    event: message,
  });

  scheduleFlush();
}

function scheduleFlush(): void {
  if (flushTimer || !canPersist()) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, 2000);
}

async function flush(): Promise<void> {
  if (!canPersist()) return;
  const result = await browser.storage.local.get(KEYS.logs);
  const stored = (result[KEYS.logs] as LogEntry[]) || [];
  persisted = [...stored, ...ring].slice(-PERSIST_CAP);
  ring = [];
  await browser.storage.local.set({ [KEYS.logs]: persisted });
}

export function getLogBuffer(): LogEntry[] {
  return [...ring];
}

export async function getPersistedLogs(): Promise<LogEntry[]> {
  if (!canPersist()) return [...ring];
  const result = await browser.storage.local.get(KEYS.logs);
  const stored = result[KEYS.logs] as LogEntry[] | undefined;
  return Array.isArray(stored) ? stored : [];
}

export async function clearLogs(): Promise<void> {
  ring = [];
  persisted = [];
  if (canPersist()) await browser.storage.local.remove(KEYS.logs);
}

export function isLevelEnabled(level: LogLevel, min: LogLevel = 'info'): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[min];
}

export interface Logger {
  debug: (message: string) => void;
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
}

// Store original console methods
const origConsoleLog = console.log;
const origConsoleWarn = console.warn;
const origConsoleError = console.error;
const origConsoleInfo = console.info;

let consoleIntercepted = false;

export function interceptConsoleLogs(source: string = 'console'): void {
  if (consoleIntercepted) return;
  consoleIntercepted = true;

  const safePush = (level: LogLevel, args: any[]) => {
    try {
      const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      push(level, source, msg);
    } catch {
      push(level, source, '[Error stringifying log arguments]');
    }
  };

  console.log = (...args: any[]) => {
    origConsoleLog.apply(console, args);
    safePush('info', args);
  };
  console.info = (...args: any[]) => {
    origConsoleInfo.apply(console, args);
    safePush('info', args);
  };
  console.warn = (...args: any[]) => {
    origConsoleWarn.apply(console, args);
    safePush('warn', args);
  };
  console.error = (...args: any[]) => {
    origConsoleError.apply(console, args);
    safePush('error', args);
  };
}

export function createLogger(source: string, minLevel: LogLevel = 'info'): Logger {
  const log = (level: LogLevel, message: string): void => {
    if (!isLevelEnabled(level, minLevel)) return;
    push(level, source, message);
  };
  return {
    debug: (m) => log('debug', m),
    info: (m) => log('info', m),
    warn: (m) => log('warn', m),
    error: (m) => log('error', m),
  };
}
