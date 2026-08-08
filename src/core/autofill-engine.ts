import type {
  AppConfig,
  AutofillProgress,
  DetectedField,
  FillReport,
  FormHints,
  Profile,
  ResumeFile,
  ResumeUploadStatus,
  RunReport,
  RunTimings,
  SessionStatus,
  Templates,
} from '@/src/shared/types';
import type { AtsAdapter } from '@/src/adapters/types';
import {
  BASE_FIELD_DICTIONARY,
  applyFieldOverrides,
  mergeFieldDictionaries,
} from '@/src/core/field-dictionary';
import { detectFields } from '@/src/core/field-detector';
import {
  fieldFingerprint,
  findScope,
  hasFormControls,
  isVisible,
  scanControls,
  sleep,
  waitForControl,
  waitForMutation,
  withJitter,
} from '@/src/core/dom-scanner';
import { fillStep, uploadResumeVerified } from '@/src/core/field-mapper';
import { loadFieldOverrides } from '@/src/core/overrides';
import type { FieldOverrides } from '@/src/shared/types';
import { recordUnknownField } from '@/src/core/unknown-fields';
import { recordUnknownLabel } from '@/src/core/learning-db';
import { captureDomSnapshot, saveFailureCapture } from '@/src/core/failure-capture';
import { clearDryRunHighlights } from '@/src/core/dry-run';
import { createLogger } from '@/src/core/logger';
import { MAX_NOCHANGE_STEPS, MAX_STEPS, STEP_TIMEOUT_MS } from '@/src/shared/constants';

export type StepResult = 'next' | 'review' | 'done' | 'error';

const SUBMIT_PATTERNS = [
  /^submit\b/,
  /submit application/,
  /send application/,
  /apply now/,
  /apply for this job/,
  /^apply$/,
  /^finish$/,
  /^done$/,
  /complete application/,
  /finalize/,
];

const NEXT_PATTERNS = [
  /^next\b/,
  /^continue\b/,
  /^forward\b/,
  /^review\b/,
  /save and continue/,
  /save & continue/,
  /continue to/,
];

export function classifyButton(text: string): 'next' | 'submit' | null {
  const t = text.toLowerCase().trim();
  if (!t) return null;
  if (SUBMIT_PATTERNS.some((re) => re.test(t))) return 'submit';
  if (NEXT_PATTERNS.some((re) => re.test(t))) return 'next';
  return null;
}

interface Action {
  kind: 'next' | 'submit';
  el: Element;
}

const BUTTON_SELECTOR = 'button, input[type="button"], input[type="submit"], a[role="button"]';

function isSubmitControl(el: Element): boolean {
  return el.matches('button[type="submit"], input[type="submit"]');
}

export function chooseAction(scope: Element | Document, hints?: FormHints): Action | null {
  const roots: Array<Element | Document> = scope instanceof Document ? [document] : [scope, scope.ownerDocument ?? document];
  const seen = new Set<Element>();
  const buttons: Element[] = [];
  for (const root of roots) {
    for (const el of Array.from(root.querySelectorAll(BUTTON_SELECTOR))) {
      if (isVisible(el) && !seen.has(el)) {
        seen.add(el);
        buttons.push(el);
      }
    }
  }
  const skip = hints?.skipButtonSelectors ?? [];
  let next: Element | null = null;
  let submit: Element | null = null;
  for (const el of buttons) {
    if (skip.some((s) => el.matches(s))) continue;
    const kind = classifyButton(el.textContent ?? '');
    if (kind === 'next' && !next) next = el;
    if (kind === 'submit' && !submit) submit = el;
  }
  if (!next) {
    for (const root of roots) {
      for (const selector of hints?.nextButtonSelectors ?? []) {
        const el = root.querySelector(selector);
        if (el && isVisible(el) && !seen.has(el)) {
          seen.add(el);
          next = el;
          break;
        }
      }
      if (next) break;
    }
  }
  if (!submit) {
    for (const root of roots) {
      for (const selector of hints?.submitButtonSelectors ?? []) {
        const el = root.querySelector(selector);
        if (el && isVisible(el) && !seen.has(el)) {
          seen.add(el);
          submit = el;
          break;
        }
      }
      if (submit) break;
    }
  }
  if (!submit && !next) {
    const primary = buttons.find((el) => isSubmitControl(el) && !skip.some((s) => el.matches(s)));
    if (primary) submit = primary;
  }
  if (submit) return { kind: 'submit', el: submit };
  if (next) return { kind: 'next', el: next };
  return null;
}

export interface AutofillEngineDeps {
  config: AppConfig;
  profile: Profile;
  templates: Templates;
  adapter: AtsAdapter;
  onStatus: (progress: AutofillProgress) => void;
  resume?: () => Promise<ResumeFile | null>;
}

export class AutofillEngine {
  private readonly deps: AutofillEngineDeps;
  private readonly logger = createLogger('engine');
  private status: SessionStatus = 'idle';
  private paused = false;
  private running = false;
  private forceSubmit = false;
  private step = 0;
  private noChangeCount = 0;
  private resumeWaiter: (() => void) | null = null;
  private overrides: FieldOverrides = {};
  private lastFields: DetectedField[] = [];
  private lastReport: FillReport | null = null;
  private lastScope: Element | Document | null = null;
  private resumeFile: ResumeFile | null = null;
  private resumeUploaded = false;
  private nextDetected = false;
  private reviewDetected = false;
  private startedAt = 0;
  private runReport: RunReport | null = null;
  private navigationSteps: string[] = [];
  private warnings: string[] = [];
  private timings: RunTimings = { scanMs: 0, detectMs: 0, fillMs: 0, resumeMs: 0, totalMs: 0 };

  constructor(deps: AutofillEngineDeps) {
    this.deps = deps;
  }

  getFields(): DetectedField[] {
    return this.lastFields;
  }

  getReport(): FillReport | null {
    return this.lastReport;
  }

  getProgress(): AutofillProgress {
    const stepInfo = this.deps.adapter.currentStep?.(document) ?? null;
    const fieldsTotal = this.lastFields.length;
    const fieldsFilled = this.lastFields.filter((f) => f.status === 'filled').length;
    const fieldsUnknown = this.lastFields.filter((f) => f.type === 'unknown').length;
    return {
      status: this.status,
      step: this.step,
      totalSteps: this.step,
      platform: this.deps.adapter.id,
      stepLabel: stepInfo?.label,
      stepIndex: stepInfo?.index,
      stepTotal: stepInfo?.total,
      fieldsTotal,
      fieldsFilled,
      fieldsMissing: Math.max(0, fieldsTotal - fieldsFilled),
      fieldsUnknown,
      resumeUploaded: this.resumeUploaded,
      nextDetected: this.nextDetected,
      reviewDetected: this.reviewDetected,
      dryRun: this.deps.config.dryRun,
      dryRunSummary: this.lastReport?.dryRunSummary,
      report: this.lastReport ?? undefined,
      runReport: this.runReport ?? undefined,
    };
  }

  isRunning(): boolean {
    return this.running;
  }

  getStatus(): SessionStatus {
    return this.status;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.forceSubmit = false;
    this.step = 0;
    this.noChangeCount = 0;
    this.resumeUploaded = false;
    this.nextDetected = false;
    this.reviewDetected = false;
    this.startedAt = Date.now();
    this.runReport = null;
    this.navigationSteps = [];
    this.warnings = [];
    this.timings = { scanMs: 0, detectMs: 0, fillMs: 0, resumeMs: 0, totalMs: 0 };
    this.resumeFile = this.deps.resume ? await this.deps.resume() : null;
    this.overrides = await loadFieldOverrides();
    if (!this.deps.config.dryRun) clearDryRunHighlights();
    this.emit('filling');
    try {
      const ready = await this.ensureForm();
      if (!ready) {
        this.logger.warn('no application form found');
        this.warnings.push('No application form found on this page');
        this.finish('error');
        return;
      }
      await this.loop();
    } catch (error) {
      this.logger.error(`autofill crashed: ${String(error)}`);
      this.warnings.push(`Autofill crashed: ${String(error)}`);
      this.finish('error');
    }
  }

  pause(): void {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.emit('paused');
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.resumeWaiter?.();
    this.resumeWaiter = null;
    this.emit('filling');
  }

  async continueAfterReview(): Promise<void> {
    if (this.running) return;
    this.forceSubmit = true;
    this.running = true;
    await this.loop();
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.resumeWaiter?.();
    this.resumeWaiter = null;
    this.finish('idle');
  }

  private finish(status: SessionStatus): void {
    this.running = false;
    this.paused = false;
    this.runReport = this.buildReport(status);
    if (status === 'error') {
      void this.captureFailure();
    }
    this.emit(status);
  }

  private buildReport(status: SessionStatus): RunReport | null {
    if (this.startedAt <= 0) return null;
    const endedAt = Date.now();
    const detection = this.deps.adapter.detect?.(document, new URL(location.href)) ?? null;
    const job = detection?.job ?? null;
    const stepInfo = this.deps.adapter.currentStep?.(document) ?? null;
    const fields = this.lastFields;
    const fieldsFilled = fields.filter((f) => f.status === 'filled').length;
    const fieldsUnknown = fields.filter((f) => f.type === 'unknown').length;
    const resumeUpload: ResumeUploadStatus = this.resumeUploaded ? 'uploaded' : this.resumeFile ? 'manual' : 'none';
    return {
      id: `run-${this.startedAt}`,
      startedAt: this.startedAt,
      endedAt,
      durationMs: endedAt - this.startedAt,
      platform: this.deps.adapter.id,
      company: job?.company ?? '',
      role: job?.title ?? '',
      url: location.href,
      fieldsFound: fields.length,
      fieldsFilled,
      fieldsUnknown,
      resumeUpload,
      navigationSteps: [...this.navigationSteps],
      stoppedAt: status,
      currentStep: stepInfo?.label ?? '',
      success: status === 'done',
      warnings: [...this.warnings],
      timings: { ...this.timings, totalMs: endedAt - this.startedAt },
    };
  }

  private async captureFailure(): Promise<void> {
    const fields = this.lastFields;
    const scope = this.lastScope ?? findScope(document, this.hints().containerSelector);
    await saveFailureCapture({
      platform: this.deps.adapter.id,
      url: location.href,
      step: this.step,
      status: 'error',
      fieldCount: fields.length,
      unknownFields: fields.filter((f) => f.type === 'unknown').map((f) => f.label),
      domSnapshot: captureDomSnapshot(scope),
    });
  }

  private emit(status: SessionStatus): void {
    this.status = status;
    this.deps.onStatus(this.getProgress());
  }

  private async waitIfPaused(): Promise<void> {
    while (this.paused && this.running) {
      await new Promise<void>((resolve) => {
        this.resumeWaiter = resolve;
      });
    }
  }

  private hints(): FormHints {
    return this.deps.adapter.formHints?.() ?? {};
  }

  private dictionary(): ReturnType<typeof mergeFieldDictionaries> {
    const merged = mergeFieldDictionaries(BASE_FIELD_DICTIONARY, this.deps.adapter.fieldHints?.());
    return applyFieldOverrides(merged, this.overrides);
  }

  private findApplyButton(): Element | null {
    const hints = this.hints();
    for (const selector of hints.applyLinkSelectors ?? []) {
      const el = document.querySelector(selector);
      if (el && isVisible(el)) return el;
    }
    const candidates = Array.from(document.querySelectorAll('a, button'));
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const text = (el.textContent ?? '').trim();
      if (/^(apply|apply now|apply for this job)$/i.test(text)) return el;
    }
    return null;
  }

  private async ensureForm(): Promise<boolean> {
    const hints = this.hints();
    const scope = findScope(document, hints.containerSelector);
    if (hasFormControls(scope)) return true;
    const applyButton = this.findApplyButton();
    if (applyButton) {
      this.logger.info('clicking apply link to open the form');
      (applyButton as HTMLElement).click();
      const found = await waitForControl(document, hints.containerSelector, STEP_TIMEOUT_MS);
      if (found) return true;
    }
    return false;
  }

  private async loop(): Promise<void> {
    let lastFingerprint = '';
    while (this.running) {
      await this.waitIfPaused();
      if (!this.running) break;
      if (this.step >= MAX_STEPS) {
        this.logger.warn('step limit reached');
        this.warnings.push('Reached the maximum number of steps');
        this.finish('error');
        return;
      }
      this.step += 1;
      let result: StepResult;
      try {
        result = await this.runStep();
      } catch (error) {
        this.logger.error(`step ${this.step} failed: ${String(error)}`);
        this.warnings.push(`Step ${this.step} failed: ${String(error)}`);
        result = 'review';
      }
      if (result === 'review') {
        this.finish('review');
        return;
      }
      if (result === 'done') {
        this.finish('done');
        return;
      }
      if (result === 'error') {
        this.finish('error');
        return;
      }
      const hints = this.hints();
      const fingerprint = fieldFingerprint(scanControls(findScope(document, hints.containerSelector)));
      if (fingerprint === lastFingerprint) {
        this.noChangeCount += 1;
      } else {
        this.noChangeCount = 0;
        lastFingerprint = fingerprint;
      }
      if (this.noChangeCount >= MAX_NOCHANGE_STEPS) {
        this.logger.warn('form not advancing; stopping at review');
        this.warnings.push('Form is not advancing; stopped at review');
        this.finish('review');
        return;
      }
    }
  }

  private async runStep(): Promise<StepResult> {
    const hints = this.hints();
    const scope = findScope(document, hints.containerSelector);
    this.lastScope = scope;

    if (!hasFormControls(scope)) {
      const action = chooseAction(scope, hints);
      if (action?.kind === 'submit') {
        if (this.shouldPause()) return 'review';
        this.clickAction(action);
        return 'done';
      }
      this.logger.warn('no form controls and no submit button on step');
      return 'error';
    }

    const tScan0 = Date.now();
    const controls = scanControls(scope);
    const tDetect0 = Date.now();
    const fields = await detectFields(controls, this.dictionary(), this.overrides);
    const tFill0 = Date.now();
    this.lastFields = fields;
    const report = await fillStep(
      fields,
      this.deps.config,
      this.deps.profile,
      this.deps.templates,
      this.step,
      {
        dryRun: this.deps.config.dryRun,
        resume: this.resumeFile,
      },
    );
    const tFill1 = Date.now();
    this.timings.scanMs += tDetect0 - tScan0;
    this.timings.detectMs += tFill0 - tDetect0;
    this.timings.fillMs += tFill1 - tFill0;
    this.lastReport = report;
    this.emit('filling');

    for (const field of fields) {
      if (field.type !== 'unknown') continue;
      void recordUnknownField({
        label: field.label,
        placeholder: field.element.getAttribute('placeholder') ?? '',
        name: field.element.getAttribute('name') ?? '',
        url: location.href,
        platform: this.deps.adapter.id,
        step: this.step,
        required: field.required,
      });
      void recordUnknownLabel(field.label);
    }

    this.resumeUploaded = this.resumeUploaded || fields.some((f) => f.type === 'resume' && f.status === 'filled');

    if (!this.deps.config.dryRun && this.resumeFile && !this.resumeUploaded) {
      const tResume0 = Date.now();
      const uploaded = await uploadResumeVerified(scope, this.resumeFile);
      this.timings.resumeMs += Date.now() - tResume0;
      if (uploaded) {
        this.resumeUploaded = true;
        this.logger.info(`resume uploaded: ${this.resumeFile.name}`);
      } else {
        this.logger.warn('resume could not be uploaded automatically; attach it manually before submitting');
        this.warnings.push('Resume could not be uploaded automatically — attach it before submitting');
      }
      this.emit('filling');
    }

    if (this.deps.config.dryRun) {
      this.logger.info('dry run complete — no buttons clicked');
      return 'review';
    }

    const action = chooseAction(scope, hints);
    if (!action) {
      this.logger.warn(`no next/submit button found on step ${this.step}`);
      return 'error';
    }

    this.nextDetected = this.nextDetected || action.kind === 'next';
    this.reviewDetected = this.reviewDetected || action.kind === 'submit';

    if (action.kind === 'submit') {
      if (this.shouldPause()) {
        this.logger.info(`step ${this.step} is final; pausing at review`);
        return 'review';
      }
      this.clickAction(action);
      return 'done';
    }

    await sleep(withJitter(this.deps.config.timing.nextStepDelayMs, this.deps.config.timing.jitterMs));
    this.logger.info(`step ${this.step}: clicking next`);
    const mutation = waitForMutation(scope instanceof Document ? document.body : scope, STEP_TIMEOUT_MS);
    this.clickAction(action);
    await mutation;
    return 'next';
  }

  private shouldPause(): boolean {
    return this.deps.config.pauseBeforeSubmit && !this.forceSubmit;
  }

  private clickAction(action: Action): void {
    const label = (action.el.textContent ?? '').trim() || action.kind;
    this.navigationSteps.push(label);
    (action.el as HTMLElement).click();
  }
}
