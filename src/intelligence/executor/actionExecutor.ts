import { PageState } from '../models/State';
import type { ActionResult, ClickOptions, FillOptions, SelectOptions, UploadOptions, VerifyOptions } from '../models/Decision';
import type { ScoredCandidate } from '../models/Candidate';
import type { SessionMemory } from '../models/Memory';
import { Verifier } from './verifier';
import { scrollIntoViewIfNeeded, isVisible } from '../utils/domUtils';
import { DEFAULT_TIMEOUTS, MAX_ATTEMPTS_PER_ACTION } from '../utils/constants';
import { logger } from '../utils/logging';

export interface ActionExecutorOptions {
  verifier?: Verifier;
  defaultTimeoutMs?: number;
  maxAttempts?: number;
}

export class ActionExecutor {
  private verifier: Verifier;
  private defaultTimeoutMs: number;
  private maxAttempts: number;

  constructor(options: ActionExecutorOptions = {}) {
    this.verifier = options.verifier || new Verifier();
    this.defaultTimeoutMs = options.defaultTimeoutMs || DEFAULT_TIMEOUTS.ACTION;
    this.maxAttempts = options.maxAttempts || MAX_ATTEMPTS_PER_ACTION;
  }

  async click(candidate: ScoredCandidate, options: ClickOptions = {}, memory: SessionMemory): Promise<ActionResult> {
    const started = Date.now();

    try {
      const element = await this.findElement(candidate, options);
      if (!element) {
        return this.failure('click', candidate, 'ELEMENT_NOT_FOUND', Date.now() - started, memory);
      }

      if (options.requireVisible !== false && !isVisible(element)) {
        return this.failure('click', candidate, 'ELEMENT_NOT_VISIBLE', Date.now() - started, memory);
      }

      if (options.requireEnabled !== false && element.hasAttribute('disabled')) {
        return this.failure('click', candidate, 'ELEMENT_DISABLED', Date.now() - started, memory);
      }

      scrollIntoViewIfNeeded(element);
      element.click();

      if (options.waitForState) {
        const verified = await this.verifier.waitForState(options.waitForState, options.navigationTimeoutMs);
        if (!verified) {
          return this.failure('click', candidate, 'VERIFICATION_FAILED', Date.now() - started, memory);
        }
      } else if (options.waitForNavigation) {
        await this.verifier.waitForNavigation(options.navigationTimeoutMs);
      }

      return this.success('click', candidate, Date.now() - started, memory, options.waitForState || undefined);
    } catch (error) {
      logger.error('Click failed', { intent: candidate.intent }, error as Error);
      return this.failure('click', candidate, 'ACTION_FAILED', Date.now() - started, memory, (error as Error).message);
    }
  }

  async fill(candidate: ScoredCandidate, options: FillOptions, memory: SessionMemory): Promise<ActionResult> {
    const started = Date.now();

    try {
      const element = await this.findElement(candidate, options);
      if (!element) {
        return this.failure('fill', candidate, 'ELEMENT_NOT_FOUND', Date.now() - started, memory);
      }

      scrollIntoViewIfNeeded(element);

      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (options.clearFirst !== false) {
          element.value = '';
        }
        element.value = options.value;

        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (element.getAttribute('contenteditable') === 'true') {
        element.textContent = options.value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        return this.failure('fill', candidate, 'ACTION_FAILED', Date.now() - started, memory, 'Element is not fillable');
      }

      if (options.verify !== false) {
        const verified = await this.verifier.verifyFill(element, options.value);
        if (!verified) {
          return this.failure('fill', candidate, 'VERIFICATION_FAILED', Date.now() - started, memory);
        }
      }

      return this.success('fill', candidate, Date.now() - started, memory);
    } catch (error) {
      logger.error('Fill failed', { intent: candidate.intent }, error as Error);
      return this.failure('fill', candidate, 'ACTION_FAILED', Date.now() - started, memory, (error as Error).message);
    }
  }

  async select(candidate: ScoredCandidate, options: SelectOptions, memory: SessionMemory): Promise<ActionResult> {
    const started = Date.now();

    try {
      const element = await this.findElement(candidate, options);
      if (!element) {
        return this.failure('select', candidate, 'ELEMENT_NOT_FOUND', Date.now() - started, memory);
      }

      scrollIntoViewIfNeeded(element);

      if (element instanceof HTMLSelectElement) {
        const option = Array.from(element.options).find(o =>
          o.value === options.option || o.text.trim() === options.option || o.label === options.option
        );

        if (!option) {
          return this.failure('select', candidate, 'ACTION_FAILED', Date.now() - started, memory, `Option "${options.option}" not found`);
        }

        element.value = option.value;
        element.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const role = element.getAttribute('role');
        if (role === 'combobox' || role === 'listbox' || element.tagName === 'input') {
          const input = element as HTMLInputElement;
          input.value = options.option;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          return this.failure('select', candidate, 'ACTION_FAILED', Date.now() - started, memory, 'Element is not a select');
        }
      }

      if (options.verify !== false) {
        const verified = await this.verifier.verifySelect(element, options.option);
        if (!verified) {
          return this.failure('select', candidate, 'VERIFICATION_FAILED', Date.now() - started, memory);
        }
      }

      return this.success('select', candidate, Date.now() - started, memory);
    } catch (error) {
      logger.error('Select failed', { intent: candidate.intent }, error as Error);
      return this.failure('select', candidate, 'ACTION_FAILED', Date.now() - started, memory, (error as Error).message);
    }
  }

  async upload(candidate: ScoredCandidate, options: UploadOptions, memory: SessionMemory): Promise<ActionResult> {
    const started = Date.now();

    try {
      const element = await this.findElement(candidate, options);
      if (!element) {
        return this.failure('upload', candidate, 'ELEMENT_NOT_FOUND', Date.now() - started, memory);
      }

      if (!(element instanceof HTMLInputElement) || element.type !== 'file') {
        return this.failure('upload', candidate, 'ACTION_FAILED', Date.now() - started, memory, 'Element is not a file input');
      }

      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(options.file);
      element.files = dataTransfer.files;

      element.dispatchEvent(new Event('change', { bubbles: true }));

      if (options.verify !== false) {
        const verified = await this.verifier.verifyUpload(element, options.file);
        if (!verified) {
          return this.failure('upload', candidate, 'VERIFICATION_FAILED', Date.now() - started, memory);
        }
      }

      return this.success('upload', candidate, Date.now() - started, memory);
    } catch (error) {
      logger.error('Upload failed', { intent: candidate.intent }, error as Error);
      return this.failure('upload', candidate, 'ACTION_FAILED', Date.now() - started, memory, (error as Error).message);
    }
  }

  async verify(candidate: ScoredCandidate | null, options: VerifyOptions, memory: SessionMemory): Promise<ActionResult> {
    const started = Date.now();

    try {
      const verified = await this.verifier.verify(options);

      return {
        success: verified,
        intent: options.expectedState ? 'VERIFY' : 'verify',
        action: 'verify',
        target: candidate,
        durationMs: Date.now() - started,
        error: verified ? undefined : 'Verification failed',
        stateChanged: false,
        previousState: getCurrentState(memory),
        newState: null,
        verificationResult: undefined
      };
    } catch (error) {
      logger.error('Verify failed', {}, error as Error);
      return this.failure('verify', candidate, 'VERIFICATION_FAILED', Date.now() - started, memory, (error as Error).message);
    }
  }

  async wait(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }

  private async findElement(candidate: ScoredCandidate, options: ClickOptions | FillOptions | SelectOptions | UploadOptions): Promise<HTMLElement | null> {
    const timeoutMs = options.timeoutMs || this.defaultTimeoutMs;
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      try {
        const element = document.querySelector(candidate.selector) as HTMLElement;
        if (element) return element;
      } catch {
        // invalid selector - try alternative
      }

      if (candidate.alternativeSelectors && candidate.alternativeSelectors.length > 0) {
        for (const selector of candidate.alternativeSelectors) {
          try {
            const element = document.querySelector(selector) as HTMLElement;
            if (element) return element;
          } catch {
            continue;
          }
        }
      }

      if (candidate.elementSnapshot?.attributes['id']) {
        const byId = document.getElementById(candidate.elementSnapshot.attributes['id']);
        if (byId) return byId;
      }

      if (candidate.elementSnapshot?.ariaLabel) {
        try {
          const byAria = document.querySelector(`[aria-label="${candidate.elementSnapshot.ariaLabel}"]`) as HTMLElement;
          if (byAria) return byAria;
        } catch {
          continue;
        }
      }

      await this.wait(200);
    }

    return null;
  }

  private success(
    action: ActionResult['action'],
    candidate: ScoredCandidate,
    durationMs: number,
    memory: SessionMemory,
    expectedState?: PageState
  ): ActionResult {
    const previousState = getCurrentState(memory);
    return {
      success: true,
      intent: candidate.intent,
      action,
      target: candidate,
      durationMs,
      stateChanged: !!expectedState,
      previousState,
      newState: expectedState || null
    };
  }

  private failure(
    action: ActionResult['action'],
    candidate: ScoredCandidate | null,
    error: string,
    durationMs: number,
    memory: SessionMemory,
    detail?: string
  ): ActionResult {
    if (candidate) {
      recordElementFailure(memory, candidate.selector, candidate.intent);
      recordFailedIntent(memory, candidate.intent);
    }

    return {
      success: false,
      intent: candidate?.intent || 'unknown',
      action,
      target: candidate,
      durationMs,
      error: detail ? `${error}: ${detail}` : error,
      stateChanged: false,
      previousState: getCurrentState(memory),
      newState: null
    };
  }
}

export function createExecutor(options?: ActionExecutorOptions): ActionExecutor {
  return new ActionExecutor(options);
}

function getCurrentState(memory: SessionMemory): PageState {
  const last = memory.stateHistory[memory.stateHistory.length - 1];
  return last ? last.state : PageState.UNKNOWN;
}

function recordElementFailure(memory: SessionMemory, selector: string, intent: string): void {
  const key = `${intent}:${selector}`;
  const existing = memory.knownElements.get(key);
  if (existing) {
    existing.failureCount++;
    existing.lastSeen = Date.now();
  } else {
    memory.knownElements.set(key, {
      elementId: `known_${key}`,
      intent,
      selector,
      score: 0.5,
      successCount: 0,
      failureCount: 1,
      lastSeen: Date.now(),
      platforms: [memory.platform],
      states: [getCurrentState(memory)]
    });
  }
}

function recordFailedIntent(memory: SessionMemory, intent: string): void {
  memory.failedIntents.set(intent, (memory.failedIntents.get(intent) || 0) + 1);
}