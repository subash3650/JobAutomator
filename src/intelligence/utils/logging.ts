import { createLogger } from '@/src/core/logger';

const coreLog = createLogger('intelligence', 'debug');

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  SILENT = 4
}

export interface LogContext {
  module?: string;
  intent?: string;
  goal?: string;
  state?: string;
  url?: string;
  timestamp?: string;
  [key: string]: string | number | boolean | undefined;
}

export interface LoggerOptions {
  level: LogLevel;
  enabled: boolean;
  context: LogContext;
}

const DEFAULT_OPTIONS: LoggerOptions = {
  level: LogLevel.INFO,
  enabled: true,
  context: {}
};

class Logger {
  private options: LoggerOptions = { ...DEFAULT_OPTIONS };

  configure(options: Partial<LoggerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  setLevel(level: LogLevel): void {
    this.options.level = level;
  }

  setEnabled(enabled: boolean): void {
    this.options.enabled = enabled;
  }

  debug(message: string, context?: LogContext): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  info(message: string, context?: LogContext): void {
    this.log(LogLevel.INFO, message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.log(LogLevel.WARN, message, context);
  }

  error(message: string, context?: LogContext, error?: Error): void {
    this.log(LogLevel.ERROR, message, context, error);
  }

  private log(level: LogLevel, message: string, context?: LogContext, error?: Error): void {
    if (!this.options.enabled || level < this.options.level) return;

    const timestamp = new Date().toISOString();
    const combinedContext: LogContext = { ...this.options.context, ...context, timestamp };
    const contextStr = Object.keys(combinedContext)
      .filter(key => combinedContext[key] !== undefined)
      .map(key => `${key}=${combinedContext[key]}`)
      .join(' ');

    const prefix = `[Intelligence]`;
    const fullMessage = `${prefix} [${LogLevel[level]}] ${message}`;

    const consoleMethod = (() => {
      switch (level) {
        case LogLevel.DEBUG: return 'debug';
        case LogLevel.INFO: return 'info';
        case LogLevel.WARN: return 'warn';
        case LogLevel.ERROR: return 'error';
        default: return 'log';
      }
    })() as 'debug' | 'info' | 'warn' | 'error' | 'log';

    if (contextStr) {
      console[consoleMethod](fullMessage, contextStr);
    } else {
      console[consoleMethod](fullMessage);
    }

    const coreMessage = contextStr ? `${fullMessage} ${contextStr}` : fullMessage;
    if (level >= LogLevel.ERROR) coreLog.error(coreMessage);
    else if (level >= LogLevel.WARN) coreLog.warn(coreMessage);
    else if (level >= LogLevel.INFO) coreLog.info(coreMessage);
    else coreLog.debug(coreMessage);

    if (error && level >= LogLevel.ERROR) {
      console[consoleMethod](error);
    }
  }
}

export const logger = new Logger();

export function createModuleLogger(moduleName: string): Logger {
  return new Logger();
}

export function logDebug(message: string, context?: LogContext): void {
  logger.debug(message, context);
}

export function logInfo(message: string, context?: LogContext): void {
  logger.info(message, context);
}

export function logWarn(message: string, context?: LogContext): void {
  logger.warn(message, context);
}

export function logError(message: string, context?: LogContext, error?: Error): void {
  logger.error(message, context, error);
}

export function initLogger(config: Partial<LoggerOptions>): void {
  logger.configure(config);
}