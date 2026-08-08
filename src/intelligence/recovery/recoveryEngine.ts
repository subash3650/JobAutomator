import type { RecoveryPolicy, FailureContext, RecoveryResult, RecoveryStep } from '../models/Recovery';
import { PageState } from '../models/State';
import type { SessionMemory } from '../models/Memory';
import { PolicyRegistry } from './policyRegistry';
import { capturePageSnapshot } from '../snapshot/pageSnapshot';
import { PageClassifier } from '../understanding/pageClassifier';
import { logger } from '../utils/logging';

export interface RecoveryEngineOptions {
  registry?: PolicyRegistry;
  maxTotalAttempts?: number;
}

export class RecoveryEngine {
  private registry: PolicyRegistry;
  private maxTotalAttempts: number;
  private classifier: PageClassifier;

  constructor(options: RecoveryEngineOptions = {}) {
    this.registry = options.registry || new PolicyRegistry();
    this.maxTotalAttempts = options.maxTotalAttempts || 5;
    this.classifier = new PageClassifier();
  }

  async recover(failure: FailureContext): Promise<RecoveryResult> {
    const started = Date.now();
    const applicablePolicies = this.registry.findPolicies(failure);
    const executedSteps: RecoveryStep[] = [];
    let attemptsUsed = 0;

    if (applicablePolicies.length === 0) {
      logger.warn('No recovery policy matched the failure', { error: failure.error });
      return {
        success: false,
        policyId: '',
        executedSteps: [],
        finalState: this.getCurrentState(failure.memory),
        error: `No recovery policy matched: ${failure.error}`,
        attemptsUsed: 0,
        durationMs: Date.now() - started
      };
    }

    for (const policy of applicablePolicies) {
      if (attemptsUsed >= policy.maxAttempts) continue;
      if (attemptsUsed >= this.maxTotalAttempts) break;

      logger.info(`Applying recovery policy "${policy.name}"`, {
        policyId: policy.id,
        error: failure.error
      });

      for (const step of policy.steps) {
        if (attemptsUsed >= this.maxTotalAttempts) break;

        const stepResult = await this.executeStep(step, failure);
        executedSteps.push(step);

        if (step.action === 'wait') {
          const ms = (step.params?.ms as number) || 1000;
          await new Promise(resolve => setTimeout(resolve, ms));
        }

        if (stepResult.recovered) {
          const finalState = this.getCurrentState(failure.memory);
          const result: RecoveryResult = {
            success: true,
            policyId: policy.id,
            executedSteps,
            finalState,
            attemptsUsed,
            durationMs: Date.now() - started
          };
          logger.info(`Recovery successful via policy "${policy.name}"`, { finalState });
          return result;
        }

        attemptsUsed++;
      }

      attemptsUsed = Math.min(attemptsUsed, policy.maxAttempts);
    }

    return {
      success: false,
      policyId: applicablePolicies[applicablePolicies.length - 1]?.id || '',
      executedSteps,
      finalState: this.getCurrentState(failure.memory),
      error: 'All recovery policies exhausted',
      attemptsUsed,
      durationMs: Date.now() - started
    };
  }

  private async executeStep(
    step: RecoveryStep,
    failure: FailureContext
  ): Promise<{ recovered: boolean }> {
    try {
      switch (step.action) {
        case 'rebuild_snapshot': {
          const snapshot = capturePageSnapshot();
          failure.memory.currentSnapshotId = snapshot.id;
          return { recovered: false };
        }

        case 'retry':
          return { recovered: true };

        case 'wait': {
          const ms = (step.params?.ms as number) || 1000;
          await new Promise(resolve => setTimeout(resolve, ms));
          return { recovered: false };
        }

        case 'scroll': {
          window.scrollBy({ top: (step.params?.delta as number) || 300, behavior: 'smooth' });
          await new Promise(resolve => setTimeout(resolve, 300));
          return { recovered: true };
        }

        case 'refresh_page':
          return { recovered: false };

        case 'navigate_back':
          return { recovered: false };

        case 'reopen_modal':
          return { recovered: false };

        case 'relogin':
          return { recovered: false };

        case 'search_alternative':
          return { recovered: false };

        case 'dismiss_overlay': {
          const overlays = document.querySelectorAll('[role="dialog"], [role="alertdialog"], .modal-overlay, .backdrop');
          for (const overlay of overlays) {
            const closeBtn = overlay.querySelector('button[aria-label*="Close"], button[aria-label*="Dismiss"], button[class*="close"], .close-button');
            if (closeBtn instanceof HTMLElement) {
              closeBtn.click();
            } else {
              (overlay as HTMLElement).style.display = 'none';
            }
          }
          await new Promise(resolve => setTimeout(resolve, 300));
          return { recovered: true };
        }

        case 'switch_strategy':
          return { recovered: false };

        default:
          return { recovered: false };
      }
    } catch (error) {
      logger.error(`Recovery step failed: ${step.action}`, {}, error as Error);
      return { recovered: false };
    }
  }

  private getCurrentState(memory: SessionMemory): PageState {
    try {
      const snapshot = capturePageSnapshot();
      return this.classifier.classify(snapshot).state;
    } catch {
      return PageState.UNKNOWN;
    }
  }
}

export function createRecoveryEngine(options?: RecoveryEngineOptions): RecoveryEngine {
  return new RecoveryEngine(options);
}