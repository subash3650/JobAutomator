import { PageState } from '../models/State';
import type { VerificationResult, VerifyOptions } from '../models/Decision';
import type { PageSnapshot } from '../models/Snapshot';
import { PageClassifier } from '../understanding/pageClassifier';
import { capturePageSnapshot } from '../snapshot/pageSnapshot';
import { DEFAULT_TIMEOUTS } from '../utils/constants';
import { logger } from '../utils/logging';

export interface VerifierOptions {
  classifier?: PageClassifier;
  defaultTimeoutMs?: number;
}

export class Verifier {
  private classifier: PageClassifier;
  private defaultTimeoutMs: number;

  constructor(options: VerifierOptions = {}) {
    this.classifier = options.classifier || new PageClassifier();
    this.defaultTimeoutMs = options.defaultTimeoutMs || DEFAULT_TIMEOUTS.VERIFICATION;
  }

  async verify(options: VerifyOptions): Promise<boolean> {
    const timeoutMs = options.timeoutMs || this.defaultTimeoutMs;
    const expectedState = options.expectedState;

    if (!expectedState) {
      return true;
    }

    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      try {
        const snapshot = this.captureCurrentSnapshot();
        const classification = this.classifier.classify(snapshot);

        if (classification.state === expectedState) {
          return true;
        }

        if (classification.state === PageState.BLOCKING_STATE || classification.state === PageState.LOGIN) {
          return false;
        }
      } catch {
        // ignore transient errors and retry
      }

      await new Promise(resolve => setTimeout(resolve, 250));
    }

    return false;
  }

  async waitForState(state: PageState, timeoutMs?: number): Promise<boolean> {
    return this.verify({ expectedState: state, timeoutMs });
  }

  async waitForNavigation(timeoutMs?: number): Promise<boolean> {
    const timeout = timeoutMs || DEFAULT_TIMEOUTS.NAVIGATION;
    const started = Date.now();
    const initialUrl = window.location.href;

    while (Date.now() - started < timeout) {
      if (window.location.href !== initialUrl) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }

    return false;
  }

  async verifyFill(element: HTMLElement, expectedValue: string): Promise<boolean> {
    const value = this.getValue(element);
    return value === expectedValue;
  }

  async verifySelect(element: HTMLElement, expectedOption: string): Promise<boolean> {
    if (element instanceof HTMLSelectElement) {
      return element.options[element.selectedIndex]?.text === expectedOption ||
             element.value === expectedOption ||
             element.selectedOptions[0]?.text === expectedOption;
    }

    const value = this.getValue(element);
    return value === expectedOption || value.includes(expectedOption);
  }

  async verifyUpload(element: HTMLInputElement, file: File): Promise<boolean> {
    if (!element.files || element.files.length === 0) return false;
    const uploaded = element.files[0];
    if (!uploaded) return false;
    return uploaded.name === file.name && uploaded.size === file.size;
  }

  getVerificationResult(
    passed: boolean,
    intent: string,
    expectedState: PageState,
    actualState: PageState,
    reason: string,
    durationMs: number
  ): VerificationResult {
    return {
      passed,
      intent,
      expectedState,
      actualState,
      reason,
      durationMs
    };
  }

  private getValue(element: HTMLElement): string {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return element.value;
    }
    return element.getAttribute('value') || element.textContent || '';
  }

  private captureCurrentSnapshot(): PageSnapshot {
    try {
      return capturePageSnapshot();
    } catch {
      return {
        id: 'verify_snapshot',
        timestamp: Date.now(),
        url: window.location.href,
        title: document.title,
        visibleText: document.body?.innerText || '',
        pageState: PageState.UNKNOWN,
        elements: [],
        metadata: {
          hasModal: false,
          hasEasyApplyModal: false,
          hasJobDetails: false,
          isJobClosed: false,
          hasFormFields: false,
          hasValidationErrors: false,
          hasFileInput: false,
          hasTextarea: false,
          hasReviewButton: false,
          hasSubmitButton: false,
          hasNextButton: false,
          hasAuthWall: false,
          isTerminalState: false,
          stepperPresent: false,
          stepperCurrentStep: null,
          stepperTotalSteps: null,
          loadingIndicators: 0,
          formFieldsCount: 0,
          interactiveElementsCount: 0
        },
        viewport: {
          width: window.innerWidth || 0,
          height: window.innerHeight || 0,
          scrollX: window.scrollX || 0,
          scrollY: window.scrollY || 0,
          devicePixelRatio: window.devicePixelRatio || 1
        }
      };
    }
  }
}

export function verifyState(expectedState: PageState, timeoutMs?: number): Promise<boolean> {
  return new Verifier().waitForState(expectedState, timeoutMs);
}

export function verifyNavigation(timeoutMs?: number): Promise<boolean> {
  return new Verifier().waitForNavigation(timeoutMs);
}