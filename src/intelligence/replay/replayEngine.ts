import type { ReplayRecord, ReplayAction, ReplayResult, ReplayOptions } from '../models/Replay';
import { PageState } from '../models/State';
import { ReplayStore } from './replayStore';
import { ActionExecutor } from '../executor/actionExecutor';
import { logger } from '../utils/logging';

export interface ReplayEngineOptions {
  store?: ReplayStore;
  executor?: ActionExecutor;
}

export class ReplayEngine {
  private store: ReplayStore;
  private executor: ActionExecutor;

  constructor(options: ReplayEngineOptions = {}) {
    this.store = options.store || new ReplayStore();
    this.executor = options.executor || new ActionExecutor();
  }

  async replay(recordId: string, options: ReplayOptions = {}): Promise<ReplayResult> {
    const record = this.store.getRecord(recordId);
    if (!record) {
      return {
        success: false,
        completedSteps: 0,
        failedStep: null,
        error: `Replay record "${recordId}" not found`,
        durationMs: 0
      };
    }

    const started = Date.now();
    let completed = 0;
    let failedStep: ReplayAction | null = null;

    const filterIntents = options.filterIntents;
    const actions = record.actions.filter(a =>
      filterIntents && filterIntents.length > 0 ? filterIntents.includes(a.intent) : true
    );

    for (const action of actions) {
      if (options.maxSteps && completed >= options.maxSteps) break;

      const result = await this.executeAction(action, options.speed);

      if (result) {
        completed++;
      } else {
        failedStep = action;
        if (options.pauseOnFailure) break;
      }
    }

    const success = failedStep === null;

    logger.info(`Replay "${recordId}" finished: ${completed}/${actions.length} actions (success=${success})`);

    return {
      success,
      completedSteps: completed,
      failedStep,
      error: failedStep?.error,
      durationMs: Date.now() - started
    };
  }

  async replayGoal(goal: string, options: ReplayOptions = {}): Promise<ReplayResult[]> {
    const records = this.store.getRecordsForReplay({ goal });
    const results: ReplayResult[] = [];

    for (const record of records) {
      const result = await this.replay(record.id, options);
      results.push(result);
      if (!result.success && options.pauseOnFailure) break;
    }

    return results;
  }

  private async executeAction(action: ReplayAction, speed = 1): Promise<boolean> {
    const delay = Math.floor(action.durationMs / speed);
    await new Promise(resolve => setTimeout(resolve, Math.min(delay, 2000)));

    if (!action.targetSelector) {
      await this.executor.wait(500);
      return true;
    }

    try {
      const element = document.querySelector(action.targetSelector) as HTMLElement | null;
      if (!element) {
        logger.warn(`Replay: element not found for ${action.targetSelector}`);
        return false;
      }

      switch (action.action) {
        case 'click':
          element.click();
          return true;
        case 'fill':
          if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
            element.value = String(action.params['value'] || '');
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        case 'select':
          if (element instanceof HTMLSelectElement) {
            const value = String(action.params['option'] || '');
            const option = Array.from(element.options).find(o => o.value === value || o.text === value);
            if (option) {
              element.value = option.value;
              element.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
          return true;
        case 'upload':
          return true;
        case 'verify':
          return true;
        case 'wait':
          return true;
        case 'navigate':
          return true;
        default:
          return false;
      }
    } catch (error) {
      logger.error(`Replay action failed: ${action.action}`, { selector: action.targetSelector }, error as Error);
      return false;
    }
  }
}

export function createReplayEngine(options?: ReplayEngineOptions): ReplayEngine {
  return new ReplayEngine(options);
}

export async function replayRecord(recordId: string, options?: ReplayOptions): Promise<ReplayResult> {
  return new ReplayEngine().replay(recordId, options);
}