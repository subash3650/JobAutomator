import type { PageSnapshot, ElementSnapshot, PageMetadata, ViewportInfo } from '../models/Snapshot';
import { PageState } from '../models/State';
import { captureDomSnapshot } from './domSnapshot';
import type { DomSnapshotOptions, DomSnapshotResult } from './domSnapshot';
import { captureViewportInfo, analyzeVisualPatterns } from './visualAnalyzer';
import { logger } from '../utils/logging';
import { MAX_ELEMENTS_IN_SNAPSHOT } from '../utils/constants';
import { KnowledgeLoader } from '../utils/yamlLoader';

let snapshotCounter = 0;

function generateSnapshotId(): string {
  return `snap_${Date.now()}_${snapshotCounter++}`;
}

export interface PageSnapshotOptions extends DomSnapshotOptions {
  computeMetadata?: boolean;
  url?: string;
  title?: string;
}

export function capturePageSnapshot(options: PageSnapshotOptions = {}): PageSnapshot {
  const {
    computeMetadata = true,
    url = typeof window !== 'undefined' ? window.location.href : '',
    title = typeof document !== 'undefined' ? document.title : '',
    ...domOptions
  } = options;

  const started = Date.now();
  const domResult = captureDomSnapshot(document, domOptions);
  const viewport = captureViewportInfo();
  const visibleText = extractVisibleText(domResult.elements);

  const snapshot: PageSnapshot = {
    id: generateSnapshotId(),
    timestamp: Date.now(),
    url,
    title,
    visibleText,
    pageState: PageState.UNKNOWN,
    elements: domResult.elements,
    metadata: computeMetadata ? buildPageMetadata(domResult.elements) : buildEmptyMetadata(),
    viewport
  };

  logger.debug(`Page snapshot captured in ${Date.now() - started}ms`, {
    elements: domResult.capturedCount,
    total: domResult.totalCount,
    truncated: domResult.truncated
  });

  return snapshot;
}

export async function capturePageSnapshotAsync(
  options: PageSnapshotOptions = {}
): Promise<PageSnapshot> {
  return capturePageSnapshot(options);
}

export function buildPageMetadata(elements: ElementSnapshot[]): PageMetadata {
  const visual = analyzeVisualPatterns(elements);
  const textLower = extractVisibleText(elements).toLowerCase();

  const hasModal = elements.some(e => e.ariaRole === 'dialog' || e.tagName === 'dialog');
  const hasEasyApplyModal = hasModal && isEasyApplyModal(elements);
  const hasJobDetails = elements.some(e =>
    e.ariaRole === 'main' ||
    e.tagName === 'article' ||
    textLower.includes('job description') ||
    textLower.includes('about the job')
  );
  const isJobClosed = textLower.includes('job closed') || textLower.includes('no longer accepting applications');
  const hasFormFields = elements.some(e =>
    ['input', 'textarea', 'select'].includes(e.tagName)
  );
  const hasValidationErrors = elements.some(e =>
    e.ariaRole === 'alert' ||
    e.attributes['aria-invalid'] === 'true' ||
    (e.attributes['class'] && String(e.attributes['class']).includes('error'))
  );
  const hasFileInput = elements.some(e => e.tagName === 'input' && e.attributes['type'] === 'file');
  const hasTextarea = elements.some(e => e.tagName === 'textarea' || e.tagName === 'input');
  const hasReviewButton = elements.some(e =>
    e.ariaRole === 'button' &&
    (e.text.toLowerCase().includes('review') || (e.ariaLabel || '').toLowerCase().includes('review'))
  );
  const hasSubmitButton = elements.some(e =>
    e.ariaRole === 'button' &&
    (e.text.toLowerCase().includes('submit') || (e.ariaLabel || '').toLowerCase().includes('submit'))
  );
  const hasNextButton = elements.some(e =>
    e.ariaRole === 'button' &&
    (e.text.toLowerCase().includes('next') || (e.ariaLabel || '').toLowerCase().includes('next'))
  );
  const hasAuthWall = hasLoginElements(elements);
  const isTerminalState = textLower.includes('application submitted') || textLower.includes('application sent');

  const stepper = detectStepper(elements);

  const loadingIndicators = elements.filter(e =>
    e.tagName === 'progress' ||
    e.attributes['aria-busy'] === 'true' ||
    (e.attributes['class'] && String(e.attributes['class']).includes('spinner')) ||
    (e.attributes['class'] && String(e.attributes['class']).includes('skeleton'))
  ).length;

  const formFieldsCount = elements.filter(e => ['input', 'textarea', 'select'].includes(e.tagName)).length;
  const interactiveElementsCount = elements.filter(e =>
    ['button', 'a', 'input', 'select', 'textarea'].includes(e.tagName) ||
    e.ariaRole !== ''
  ).length;

  return {
    hasModal,
    hasEasyApplyModal,
    hasJobDetails,
    isJobClosed,
    hasFormFields,
    hasValidationErrors,
    hasFileInput,
    hasTextarea,
    hasReviewButton,
    hasSubmitButton,
    hasNextButton,
    hasAuthWall,
    isTerminalState,
    stepperPresent: stepper.present,
    stepperCurrentStep: stepper.currentStep,
    stepperTotalSteps: stepper.totalSteps,
    loadingIndicators,
    formFieldsCount,
    interactiveElementsCount
  };
}

function extractVisibleText(elements: ElementSnapshot[]): string {
  const texts = elements
    .filter(e => e.visible && e.text)
    .map(e => e.text.trim())
    .filter(t => t.length > 0);

  return Array.from(new Set(texts)).join(' ');
}

function isEasyApplyModal(elements: ElementSnapshot[]): boolean {
  const textLower = extractVisibleText(elements).toLowerCase();
  return textLower.includes('easy apply') || textLower.includes('apply now');
}

function hasLoginElements(elements: ElementSnapshot[]): boolean {
  const textLower = extractVisibleText(elements).toLowerCase();
  return (
    textLower.includes('sign in') ||
    textLower.includes('log in') ||
    textLower.includes('join now') ||
    textLower.includes('create account') ||
    elements.some(e => e.attributes['class'] && String(e.attributes['class']).includes('auth-wall'))
  );
}

function detectStepper(elements: ElementSnapshot[]): { present: boolean; currentStep: number | null; totalSteps: number | null } {
  const progressElements = elements.filter(e =>
    e.tagName === 'progress' ||
    (e.attributes['role'] === 'progressbar') ||
    (e.attributes['class'] && String(e.attributes['class']).includes('stepper'))
  );

  if (progressElements.length === 0) {
    return { present: false, currentStep: null, totalSteps: null };
  }

  const first = progressElements[0];
  if (!first) {
    return { present: false, currentStep: null, totalSteps: null };
  }
  const text = first.text || '';
  const match = text.match(/(\d+)\s*\/\s*(\d+)/);
  if (match) {
    return { present: true, currentStep: Number(match[1]), totalSteps: Number(match[2]) };
  }

  const progressMatch = first.attributes['value'];
  const totalMatch = first.attributes['max'];
  if (progressMatch && totalMatch) {
    return { present: true, currentStep: Number(progressMatch), totalSteps: Number(totalMatch) };
  }

  return { present: true, currentStep: null, totalSteps: null };
}

function buildEmptyMetadata(): PageMetadata {
  return {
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
  };
}

export function snapshotToDomId(snapshotId: string): string | null {
  const el = document.querySelector(`[data-snapshot-id="${snapshotId}"]`);
  return el ? el.id : null;
}

export async function waitForStableDom(timeoutMs = 5000): Promise<void> {
  return new Promise((resolve) => {
    let checks = 0;
    let lastHtml = '';

    const check = () => {
      checks++;
      const currentHtml = document.body?.innerHTML || '';
      if (currentHtml === lastHtml || checks > 10) {
        resolve();
        return;
      }
      lastHtml = currentHtml;
      setTimeout(check, 500);
    };

    check();
    setTimeout(resolve, timeoutMs);
  });
}

export function getPlatformFromUrl(): string {
  try {
    const hostname = window.location.hostname;
    const knowledge = KnowledgeLoader.getInstance();

    const platform = Object.values(knowledge.getAllPlatforms()).find(p =>
      p.base_urls.some((url: string) => hostname.includes(url))
    );

    return platform ? platform.name : 'unknown';
  } catch {
    return 'unknown';
  }
}

export const MAX_SNAPSHOT_ELEMENTS = MAX_ELEMENTS_IN_SNAPSHOT;