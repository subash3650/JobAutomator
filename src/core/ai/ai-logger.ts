import type { BrowserPerception, AIDecision } from './ai-types';
import { sessionLogger, type SessionLogEvent } from '../session-logger';

class AILogger {
  constructor() {
    this.exposeToWindow();
  }

  public async addLog(perception: BrowserPerception, decision: AIDecision | null): Promise<void> {
    // Log AI Observation
    await sessionLogger.logEvent({
      source: 'ai',
      level: 'info',
      event: 'OBSERVATION',
      url: perception.page.url,
      data: {
        page: perception.dialog.visible ? perception.dialog.title : 'EASY_APPLY',
        fields: perception.fields.length,
        buttons: perception.buttons.length,
      },
    });

    // Log AI Ollama Request
    await sessionLogger.logEvent({
      source: 'ai',
      level: 'info',
      event: 'OLLAMA_REQUEST',
      url: perception.page.url,
      data: {
        model: 'qwen2.5:3b',
      },
    });

    // Log AI Decision
    if (decision) {
      await sessionLogger.logEvent({
        source: 'ai',
        level: 'info',
        event: 'DECISION',
        url: perception.page.url,
        data: {
          page_state: decision.pageState,
          primary_action: decision.primaryAction.action,
          complete: decision.applicationComplete,
        },
      });
    } else {
      await sessionLogger.logEvent({
        source: 'ai',
        level: 'warn',
        event: 'DECISION_FAILED',
        url: perception.page.url,
        data: {
          reason: 'Ollama unavailable, timed out, or returned invalid JSON',
        },
      });
    }
  }

  public async getSessionLogs(): Promise<SessionLogEvent[]> {
    return sessionLogger.getSessionLogs();
  }

  public async exportSession(): Promise<void> {
    return sessionLogger.exportSession();
  }

  public async exportSessionText(): Promise<string> {
    return sessionLogger.exportSessionText();
  }

  public async copySession(): Promise<string> {
    return sessionLogger.copySession();
  }

  public async clearSession(): Promise<void> {
    return sessionLogger.clearSession();
  }

  public async startNewSession(customId?: string): Promise<string> {
    return sessionLogger.startNewSession(customId);
  }

  // Backward compatibility methods
  public async getLogs(): Promise<SessionLogEvent[]> {
    return this.getSessionLogs();
  }

  public async downloadLogs(): Promise<void> {
    return this.exportSession();
  }

  public async clearLogs(): Promise<void> {
    return this.clearSession();
  }

  private exposeToWindow() {
    if (typeof window !== 'undefined') {
      (window as any).aiLogger = this;
      console.log('[AI Logger] Ready. Commands available on window.aiLogger:');
      console.log(' - await window.aiLogger.getSessionLogs()');
      console.log(' - await window.aiLogger.exportSession()');
      console.log(' - await window.aiLogger.exportSessionText()');
      console.log(' - await window.aiLogger.copySession()');
      console.log(' - await window.aiLogger.clearSession()');
      console.log(' - await window.aiLogger.startNewSession()');
    }
  }
}

export const aiLogger = new AILogger();
