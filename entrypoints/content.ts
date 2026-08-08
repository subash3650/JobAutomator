import { detectPage, getAdapterForUrl, getAdapterForUrlOrUniversal } from '@/src/adapters/registry';
import { AutofillEngine } from '@/src/core/autofill-engine';
import { applyFieldOverrides, mergeFieldDictionaries, BASE_FIELD_DICTIONARY } from '@/src/core/field-dictionary';
import { detectFields } from '@/src/core/field-detector';
import { findScope, isVisible, scanControls, waitForControl } from '@/src/core/dom-scanner';
import { loadFieldOverrides } from '@/src/core/overrides';
import { openInspector, toggleInspector } from '@/src/core/inspector';
import { closeVerificationPanel, showVerificationPanel, toggleVerificationPanel } from '@/src/core/verification-panel';
import { createLogger } from '@/src/core/logger';
import { loadConfig, loadProfile, loadResumeMeta, loadTemplates, loadAgentConfig } from '@/src/storage';
import { getFile } from '@/src/storage/idb';
import { Msg, AgentMsg, type AgentApplyJobReply, type AgentApplyProgressMessage, type AgentCaptureSnapshotReply, type AgentClickJobCardReply, type AgentCollectReply, type AgentDebugSnapshotReply, type AgentDetectApplyReply, type AgentDomDiagnosticReply, type AgentStageMessage, type AgentVerifySessionReply, type AgentPingReply, type AutofillStatusMessage, type DomDebugControlType, type DomDebugDialog, type DomDebugForm } from '@/src/messages/protocol';
import { collectLinkedInPage, findJobCardElement } from '@/src/agent/linkedin-search';
import { detectLoginState } from '@/src/agent/session-guard';
import { detectApplyMethodAsync, easyApplyOpen, openEasyApply, type ApplyDetection } from '@/src/agent/linkedin-apply';
import type { ApplyCandidate } from '@/src/shared/types';
import { captureDomSnapshot } from '@/src/core/failure-capture';
import type { AgentApplyResult, AgentStage, AtsDetection, AutofillProgress, DetectedField, PlatformId, QueueItem, ResumeFile, SessionStatus, VerificationInfo } from '@/src/shared/types';
import type { AtsAdapter } from '@/src/adapters/types';
import { getActiveTrace } from '@/src/agent/trace-buffer';
import { runIntelligentApplyLoop } from '@/src/agent/intelligent-apply';
import { isIntelligenceEngineEnabled } from '@/src/core/config';
const logger = createLogger('content', 'debug');

const DEBOUNCE_MS = 600;
const MAX_DESCRIPTION_FOR_SIGNATURE = 200;
const RESUME_KEY = 'resume';
const DETECT_SETTLE_MS = 15000;
const DETECT_RETRY_MS = 400;

let lastSignature = '';
let lastDetection: AtsDetection | null = null;
let engine: AutofillEngine | null = null;
let cachedAdapter: AtsAdapter | null = null;
let loaded = false;
let latestProgress: AutofillProgress | null = null;
let config: Awaited<ReturnType<typeof loadConfig>>;
let profile: Awaited<ReturnType<typeof loadProfile>>;
let templates: Awaited<ReturnType<typeof loadTemplates>>;

function signatureOf(detection: AtsDetection | null, url: string): string {
  if (!detection) return `${url}:null`;
  const job = detection.job;
  return JSON.stringify({
    url,
    platform: detection.platform,
    pageType: detection.pageType,
    easyApplyOpen: detection.easyApplyOpen,
    title: job?.title ?? '',
    company: job?.company ?? '',
    desc: job?.description.slice(0, MAX_DESCRIPTION_FOR_SIGNATURE) ?? '',
  });
}

function currentDetection(): AtsDetection | null {
  return detectPage(document, location.href);
}

let contextDead = false;

function isContextDead(): boolean {
  if (contextDead) return true;
  // In Chrome/Edge, if the extension is updated, chrome.runtime.id becomes undefined
  if (typeof (globalThis as any).chrome !== 'undefined' && (globalThis as any).chrome.runtime && !(globalThis as any).chrome.runtime.id) {
    contextDead = true;
    return true;
  }
  return false;
}

function sendMessageSafe(message: unknown): void {
  if (isContextDead()) return;
  try {
    const promise = browser.runtime.sendMessage(message as never);
    if (promise && typeof (promise as Promise<unknown>).catch === 'function') {
      (promise as Promise<unknown>).catch((error) => {
        contextDead = true;
        console.error('SEND FAILED', error);
      });
    }
  } catch (error) {
    contextDead = true;
    console.error('SEND FAILED', error);
  }
}

function reportDetection(): void {
  if (contextDead) return;
  const detection = currentDetection();
  const signature = signatureOf(detection, location.href);
  if (signature === lastSignature) return;
  lastSignature = signature;
  lastDetection = detection;
  logger.info(`page detected: ${detection?.platform ?? 'none'} / ${detection?.pageType ?? 'unknown'}`);
  sendMessageSafe({
    type: Msg.PageDetected,
    tabId: 0,
    url: location.href,
    detection,
  });
}

function sendAutofillStatus(status: SessionStatus, progress?: AutofillProgress): void {
  sendMessageSafe({
    type: Msg.AutofillStatus,
    tabId: 0,
    status,
    progress,
  } satisfies AutofillStatusMessage);
}

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  [config, profile, templates] = await Promise.all([loadConfig(), loadProfile(), loadTemplates()]);
  cachedAdapter = getAdapterForUrlOrUniversal(new URL(location.href));
  loaded = true;
}

async function getEngine(): Promise<AutofillEngine | null> {
  await ensureLoaded();
  if (engine) return engine;
  if (!cachedAdapter) return null;
  engine = new AutofillEngine({
    config,
    profile,
    templates,
    adapter: cachedAdapter,
    resume: loadResume,
    onStatus: (progress) => {
      latestProgress = progress;
      sendAutofillStatus(progress.status, progress);
      if (config.verificationMode) showVerificationPanel(buildVerificationInfo(progress));
    },
  });
  return engine;
}

async function loadResume(): Promise<ResumeFile | null> {
  const meta = await loadResumeMeta();
  if (!meta?.fileName) return null;
  const bytes = await getFile(RESUME_KEY);
  return bytes ? { name: meta.fileName, mime: meta.mime, bytes } : null;
}

function buildVerificationInfo(progress: AutofillProgress): VerificationInfo {
  const confidences = progress.report?.details.map((d) => d.confidence) ?? [];
  const confidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 0;
  return {
    platform: progress.platform ?? cachedAdapter?.id ?? ('linkedin' as PlatformId),
    stepLabel: progress.stepLabel ?? '',
    fieldsTotal: progress.fieldsTotal ?? 0,
    fieldsFilled: progress.fieldsFilled ?? 0,
    fieldsMissing: progress.fieldsMissing ?? 0,
    fieldsUnknown: progress.fieldsUnknown ?? 0,
    confidence,
    dryRun: progress.dryRun ?? false,
    dryRunSummary: progress.dryRunSummary,
  };
}

async function buildVerificationInfoFromDetection(): Promise<VerificationInfo | null> {
  await ensureLoaded();
  if (!cachedAdapter) return null;
  const fields = await computeFields();
  const confidence = fields.length ? fields.reduce((s, f) => s + f.confidence, 0) / fields.length : 0;
  return {
    platform: cachedAdapter.id,
    stepLabel: cachedAdapter.currentStep?.(document)?.label ?? '',
    fieldsTotal: fields.length,
    fieldsFilled: 0,
    fieldsMissing: 0,
    fieldsUnknown: fields.filter((f) => f.type === 'unknown').length,
    confidence,
    dryRun: config.dryRun,
  };
}

async function computeFields(): Promise<DetectedField[]> {
  await ensureLoaded();
  if (!cachedAdapter) return [];
  const overrides = await loadFieldOverrides();
  const dictionary = applyFieldOverrides(
    mergeFieldDictionaries(BASE_FIELD_DICTIONARY, cachedAdapter.fieldHints?.()),
    overrides,
  );
  const scope = findScope(document, cachedAdapter.formHints?.().containerSelector);
  return detectFields(scanControls(scope), dictionary, overrides);
}

async function openInspectorForPage(): Promise<void> {
  const fields = await computeFields();
  openInspector(() => fields, () => engine?.getReport() ?? null);
}

function progressPayload(status: SessionStatus, stepLabel?: string): AgentApplyProgressMessage['progress'] {
  const job = lastDetection?.job ?? null;
  return {
    jobId: lastDetection?.job?.url ?? location.href,
    title: job?.title ?? '',
    company: job?.company ?? '',
    stepLabel: stepLabel ?? '',
    fieldsFilled: latestProgress?.fieldsFilled ?? 0,
    fieldsTotal: latestProgress?.fieldsTotal ?? 0,
    status,
    platform: cachedAdapter?.id,
  };
}

function sendAgentProgress(progress: AgentApplyProgressMessage['progress']): void {
  sendMessageSafe({ type: AgentMsg.ApplyProgress, progress } satisfies AgentApplyProgressMessage);
}

function sendStage(stage: AgentStage, detail?: string): void {
  sendMessageSafe({ type: AgentMsg.Stage, stage, detail } satisfies AgentStageMessage);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function scroll(): Promise<void> {
  window.scrollBy(0, 800);
  await wait(500);
}

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? '';
}

const JOB_DETAILS_SELECTORS = [
  '.jobs-unified-top-card__job-title',
  '.job-details-actions',
  '.jobs-search__job-details--container',
  '.job-view-layout',
];

const CLOSED_SELECTORS = ['.jobs-unified-top-card--closed', '.jobs-job-details__closed'];

function hasLinkedInJobDetails(doc: Document): boolean {
  return JOB_DETAILS_SELECTORS.some((selector) => doc.querySelector(selector));
}

function isLinkedInJobClosed(doc: Document): boolean {
  if (CLOSED_SELECTORS.some((selector) => doc.querySelector(selector))) return true;
  const text = (doc.body?.innerText ?? '').slice(0, 2000);
  return /this position has been closed|job no longer available|not currently accepting applications/i.test(text);
}

function hasFormScope(doc: Document): boolean {
  if (!cachedAdapter) return false;
  const hints = cachedAdapter.formHints?.();
  const scope = findScope(doc, hints?.containerSelector);
  return scanControls(scope).length > 0;
}

function waitForDomChangeOrTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    let observer: MutationObserver | null = null;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      observer?.disconnect();
      resolve();
    };
    const timer = setTimeout(finish, ms);
    try {
      observer = new MutationObserver(() => finish());
      observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    } catch {
      finish();
    }
  });
}

function buildDetectionReply(detection: ApplyDetection): AgentDetectApplyReply {
  const title = textOf(document.querySelector('.jobs-unified-top-card__job-title')) || undefined;
  const company = textOf(document.querySelector('.jobs-unified-top-card__company-name')) || undefined;
  const reply: AgentDetectApplyReply = {
    ok: true,
    ready: true,
    applyMethod: detection.kind === 'easy-apply' ? 'easy-apply' : 'external',
    confidence: detection.kind === 'none' ? 0 : detection.confidence,
    detectedButtons: detection.candidates,
    title,
    company,
  };
  if (detection.kind === 'external') reply.externalApplyUrl = detection.url;
  return reply;
}

async function settleApplyMethod(doc: Document, url: URL, maxWaitMs: number): Promise<ApplyDetection> {
  const deadline = Date.now() + maxWaitMs;
  let detection = await detectApplyMethodAsync(doc, url);
  while (detection.kind === 'none' && Date.now() < deadline) {
    await waitForDomChangeOrTimeout(DETECT_RETRY_MS);
    detection = await detectApplyMethodAsync(doc, url);
  }
  return detection;
}

async function detectApplyOnPage(job: QueueItem | undefined, timeoutMs: number): Promise<AgentDetectApplyReply> {
  await ensureLoaded();
  const url = new URL(location.href);
  const deadline = Date.now() + timeoutMs;
  const onLinkedIn = url.hostname.includes('linkedin.com');
  const settleMs = Math.min(timeoutMs, DETECT_SETTLE_MS);
  let firstDetailsAt = 0;
  let lastCandidates: ApplyCandidate[] = [];
  let lastReason = '';

  while (Date.now() < deadline) {
    if (onLinkedIn) {
      if (isLinkedInJobClosed(document)) {
        return { ok: true, ready: false, closed: true, applyMethod: 'none' };
      }
      if (hasLinkedInJobDetails(document)) {
        if (firstDetailsAt === 0) firstDetailsAt = Date.now();
        const detection = await detectApplyMethodAsync(document, url);
        if (detection.kind !== 'none') {
          logger.debug(`apply method detected: ${detection.kind} confidence=${detection.confidence}`);
          return buildDetectionReply(detection);
        }
        lastCandidates = detection.candidates;
        lastReason = detection.reason;
        logger.debug(
          `apply method pending: candidates=${lastCandidates.length} visible=${lastCandidates.filter((c) => c.visible).length}`,
        );
        if (Date.now() - firstDetailsAt >= settleMs) {
          logger.warn(`no apply method after ${settleMs}ms settle: ${lastReason}`);
          return {
            ok: true,
            ready: true,
            applyMethod: 'none',
            confidence: 0,
            detectedButtons: lastCandidates,
            reason: lastReason,
            domSnapshot: captureDomSnapshot(document),
            title: textOf(document.querySelector('.jobs-unified-top-card__job-title')) || undefined,
            company: textOf(document.querySelector('.jobs-unified-top-card__company-name')) || undefined,
          };
        }
      }
    } else if (hasFormScope(document)) {
      return { ok: true, ready: true, applyMethod: 'none' };
    }
    await waitForDomChangeOrTimeout(DETECT_RETRY_MS);
  }
  return { ok: true, ready: false, applyMethod: 'none', reason: 'timed out waiting for job details' };
}

async function clickJobCardOnPage(jobId: string): Promise<AgentClickJobCardReply> {
  await ensureLoaded();
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const target = findJobCardElement(document, jobId);
    if (target) {
      target.scrollIntoView({ block: 'center' });
      (target as HTMLElement).click();
      return { ok: true, clicked: true };
    }
    const list = document.querySelector('.jobs-search-results-list');
    if (list) {
      list.scrollTop = (list.scrollTop ?? 0) + 1200;
      list.dispatchEvent(new Event('scroll'));
    } else {
      window.scrollBy(0, 1200);
    }
    await wait(800);
  }
  return { ok: true, clicked: false };
}

function controlTypeOf(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (tag === 'select') return 'select';
  if (tag === 'textarea') return 'textarea';
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type || 'text';
    return `input:${type.toLowerCase()}`;
  }
  return tag;
}

function debugSurfaceSnapshot(): {
  buttons: ApplyCandidate[];
  inputs: string[];
  forms: string[];
  controls: DomDebugControlType[];
  dialogs: DomDebugDialog[];
  formDetails: DomDebugForm[];
  domSnapshot: string;
  modalOpen: boolean;
} {
  const buttons: ApplyCandidate[] = [];
  for (const el of document.querySelectorAll('button, [role="button"], a[href], input[type="button"], input[type="submit"]')) {
    if (!(el instanceof HTMLElement)) continue;
    buttons.push({
      tag: el.tagName.toLowerCase(),
      text: textOf(el).slice(0, 80),
      ariaLabel: el.getAttribute('aria-label') ?? '',
      title: el.getAttribute('title') ?? '',
      href: el.getAttribute('href'),
      className: typeof el.className === 'string' ? el.className : '',
      visible: isVisible(el),
      disabled: (el as HTMLButtonElement).disabled ?? false,
    });
  }
  const inputs = Array.from(document.querySelectorAll('input, select, textarea'))
    .map((el) => {
      const name = el.getAttribute('name') ?? '';
      const id = el.id ? `#${el.id}` : '';
      const type = el.tagName.toLowerCase() === 'input' ? `[${(el as HTMLInputElement).type}]` : '';
      return `${el.tagName.toLowerCase()}${type}${name ? `[name=${name}]` : ''}${id}`;
    })
    .slice(0, 200);
  const forms = Array.from(document.forms).map((f) => f.id || f.name || `form[${f.elements.length} controls]`);

  const controlCounts = new Map<string, number>();
  const countControl = (type: string): void => {
    controlCounts.set(type, (controlCounts.get(type) ?? 0) + 1);
  };
  for (const el of document.querySelectorAll('input, select, textarea')) countControl(controlTypeOf(el));
  const controls: DomDebugControlType[] = Array.from(controlCounts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

  const dialogs: DomDebugDialog[] = Array.from(
    document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'),
  )
    .filter((el) => el instanceof HTMLElement)
    .slice(0, 20)
    .map((el) => ({
      role: el.getAttribute('role') ?? 'dialog',
      label: (el.getAttribute('aria-label') || (el as HTMLElement).innerText?.slice(0, 60) || '').trim(),
      visible: isVisible(el as HTMLElement),
      ariaModal: el.getAttribute('aria-modal') === 'true',
    }));
  const modalOpen = dialogs.some((d) => d.visible);

  const formDetails: DomDebugForm[] = Array.from(document.forms)
    .slice(0, 20)
    .map((f) => {
      const formTypes = new Map<string, number>();
      for (const el of Array.from(f.elements)) {
        if (!(el instanceof HTMLElement)) continue;
        const tag = el.tagName.toLowerCase();
        if (tag === 'input' || tag === 'select' || tag === 'textarea') {
          formTypes.set(controlTypeOf(el), (formTypes.get(controlTypeOf(el)) ?? 0) + 1);
        }
      }
      return {
        id: f.id || f.name || `form[${f.elements.length} controls]`,
        action: f.action || '',
        method: (f.method || 'get').toLowerCase(),
        controls: f.elements.length,
        types: Array.from(formTypes.entries())
          .map(([type, count]) => ({ type, count }))
          .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
      };
    });

  let domSnapshot = '';
  try {
    domSnapshot = captureDomSnapshot(document);
  } catch {
    domSnapshot = '';
  }

  return { buttons: buttons.slice(0, 300), inputs, forms, controls, dialogs, formDetails, domSnapshot, modalOpen };
}

async function runEngineForAgent(
  adapter: AtsAdapter,
  job: QueueItem,
  behavior: { autoSubmit: boolean; pauseAtReview: boolean },
): Promise<AgentApplyResult> {
  sendStage('universal-form-started', adapter.id);
  const engineConfig = {
    ...config,
    autoSubmit: behavior.autoSubmit,
    pauseBeforeSubmit: behavior.pauseAtReview || !behavior.autoSubmit,
  };
  let resumeStageSent = false;
  let filledStageSent = false;
  let reviewStageSent = false;
  let fieldDetectionSent = false;
  let unknownFieldsSent = false;
  let submitFoundSent = false;
  let lastStepLabel = '';
  let lastStep = 0;
  const resumeMeta = await loadResumeMeta();
  if (resumeMeta?.fileName) {
    sendStage('resume-selection', resumeMeta.fileName);
  }
  const engine = new AutofillEngine({
    config: engineConfig,
    profile,
    templates,
    adapter,
    resume: loadResume,
    onStatus: (progress: AutofillProgress) => {
      latestProgress = progress;
      sendAutofillStatus(progress.status, progress);
      sendAgentProgress(progressPayload(progress.status, progress.stepLabel));
      const filled = progress.fieldsFilled ?? 0;
      const total = progress.fieldsTotal ?? 0;
      const stepLabel = progress.stepLabel ?? '';
      if (!fieldDetectionSent && (total > 0 || stepLabel)) {
        sendStage('field-detection', `${total} fields on "${stepLabel}"`);
        fieldDetectionSent = true;
      }
      if (!unknownFieldsSent && (progress.fieldsUnknown ?? 0) > 0) {
        sendStage('unknown-fields', `${progress.fieldsUnknown} unknown`);
        unknownFieldsSent = true;
      }
      if (!submitFoundSent && progress.reviewDetected) {
        sendStage('submit-button-found');
        submitFoundSent = true;
      }
      if (stepLabel && stepLabel !== lastStepLabel) {
        sendStage('current-step', stepLabel);
        lastStepLabel = stepLabel;
      }
      if (progress.step > lastStep && progress.status === 'filling') {
        lastStep = progress.step;
        sendStage('click-next', `step ${progress.step}`);
        sendStage('waiting');
      }
      if (progress.resumeUploaded && !resumeStageSent) {
        sendStage('resume-upload', 'uploading resume');
        sendStage('resume-uploaded');
        resumeStageSent = true;
      }
      if (!filledStageSent && filled > 0 && ((total > 0 && filled >= total) || progress.status === 'review' || progress.status === 'done')) {
        sendStage('fields-filled');
        filledStageSent = true;
      }
      if (progress.reviewDetected && !reviewStageSent) {
        sendStage('review-reached');
        reviewStageSent = true;
      }
    },
  });
  await engine.start();

  console.log(
    "[ENGINE]",
    "status=",
    engine.getStatus(),
    "progress=",
    engine.getProgress()
);

  const status = engine.getStatus();
  const report = engine.getProgress().runReport;
  const platform = adapter.id;
  if (status === 'done') {
    sendStage('submitted');
    sendStage('application-complete');
    return { outcome: { kind: 'submitted' }, platform, runReport: report ?? undefined };
  }
  if (status === 'review') {
    sendStage('review-reached');
    return { outcome: { kind: 'review' }, platform, runReport: report ?? undefined };
  }
  const warnings = report?.warnings ?? [];
  return {
    outcome: { kind: 'failed', error: warnings[0] ?? `Autofill failed (${status})` },
    platform,
    runReport: report ?? undefined,
  };
}

async function verifyJobMatchOnPage(job: QueueItem, timeoutMs = 5000): Promise<boolean> {
  const expectedTitle = (job.title ?? '').trim().toLowerCase();
  const expectedJobId = job.jobId;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const titleEl = document.querySelector('.jobs-unified-top-card__job-title, .job-details-jobs-unified-top-card__job-title, h1');
    const actualTitle = (titleEl?.textContent ?? '').trim();
    const currentUrl = location.href;
    
    const urlMatched = expectedJobId ? currentUrl.includes(expectedJobId) : true;
    const titleMatched = expectedTitle ? actualTitle.toLowerCase().includes(expectedTitle.slice(0, 15)) : true;
    const matched = urlMatched && titleMatched;
    
    console.log(`[JOB VERIFY] expected="${job.title || job.jobId}" actual="${actualTitle || currentUrl}" matched=${matched}`);
    
    if (matched) return true;
    await new Promise(r => setTimeout(r, 500));
  }
  
  const finalTitleEl = document.querySelector('.jobs-unified-top-card__job-title, .job-details-jobs-unified-top-card__job-title, h1');
  const finalTitle = (finalTitleEl?.textContent ?? '').trim();
  const urlMatched = expectedJobId ? location.href.includes(expectedJobId) : true;
  const titleMatched = expectedTitle ? finalTitle.toLowerCase().includes(expectedTitle.slice(0, 15)) : true;
  const matched = urlMatched && titleMatched;
                   
  console.log(`[JOB VERIFY] FINAL expected="${job.title || job.jobId}" actual="${finalTitle || location.href}" matched=${matched}`);
  return matched;
}

async function applyJobOnPage(job: QueueItem): Promise<AgentApplyResult> {
  await ensureLoaded();
  const url = new URL(location.href);
  const agentConfig = await loadAgentConfig();
  const behavior = agentConfig.behavior;
  const isLinkedIn = url.hostname.includes('linkedin.com');

  if (isLinkedIn) {
    await verifyJobMatchOnPage(job);

    const method = await settleApplyMethod(document, url, 4000);
    const buttonFound = method.kind === 'easy-apply';
    console.log(`[EASY APPLY] buttonFound=${buttonFound}`);

    if (method.kind === 'none') {
      console.log('[EASY APPLY] buttonFound=false clicked=false modalOpened=false');
      return {
        outcome: { kind: 'skipped', reason: 'No apply method on this page' },
        platform: 'linkedin',
        skipReason: 'no-apply-button',
      };
    }
    if (method.kind === 'external') {
      sendStage('external-apply-found');
      return {
        outcome: { kind: 'skipped', reason: 'External apply — continuing on company site' },
        platform: 'linkedin',
        externalApplyUrl: method.url,
      };
    }
    sendStage('easy-apply-found');
    sendStage('waiting-for-modal');

    const clicked = Boolean(await openEasyApply(document));
    const modalOpened = !!document.querySelector('.jobs-easy-apply-modal');
    console.log(`[EASY APPLY] buttonFound=true clicked=${clicked} modalOpened=${modalOpened}`);

    if (!modalOpened) {
      console.log('[EASY APPLY] STOPPING: Easy Apply modal (.jobs-easy-apply-modal) did not open in DOM');
      return {
        outcome: { kind: 'failed', error: 'Easy Apply modal did not open (.jobs-easy-apply-modal missing)' },
        platform: 'linkedin',
        skipReason: 'easy-apply-missing',
      };
    }

    console.log('[APPLICATION] modalVerified=true');
    sendStage('easy-apply-clicked');
    sendStage('modal-opened');
  }

  // If intelligence engine is enabled, run the core state machine (via intelligent apply loop) for ALL platforms
  if (isIntelligenceEngineEnabled()) {
    console.log("[APPLY]", "starting intelligent engine loop");
    const currentConfig = await loadConfig();
    const currentProfile = await loadProfile();
    const currentTemplates = await loadTemplates();
    const resumeFile = await loadResume();

    let latestIntelligentProgress: AutofillProgress | null = null;
    let resumeStageSent = false;
    let reviewStageSent = false;
    let fieldDetectionSent = false;
    let lastStepLabel = '';

    const result = await runIntelligentApplyLoop(url.href, {
      config: currentConfig,
      profile: currentProfile,
      templates: currentTemplates,
      resumeFile,
      onStatusUpdate: (s) => sendStage(s),
      onProgress: (progress) => {
        latestIntelligentProgress = progress;
        sendAutofillStatus(progress.status, progress);
        sendAgentProgress(progressPayload(progress.status, progress.stepLabel));
        
        if (!fieldDetectionSent && (progress.fieldsTotal ?? 0) > 0) {
          sendStage('field-detection', `${progress.fieldsTotal} fields on "${progress.stepLabel}"`);
          fieldDetectionSent = true;
        }
        if (progress.stepLabel && progress.stepLabel !== lastStepLabel) {
          sendStage('current-step', progress.stepLabel);
          lastStepLabel = progress.stepLabel;
        }
        if (progress.resumeUploaded && !resumeStageSent) {
          sendStage('resume-upload', 'uploading resume');
          sendStage('resume-uploaded');
          resumeStageSent = true;
        }
        if (progress.reviewDetected && !reviewStageSent) {
          sendStage('review-reached');
          reviewStageSent = true;
        }
      }
    });

    if (latestIntelligentProgress) {
      const prog = latestIntelligentProgress as AutofillProgress;
      let finalStatus: SessionStatus = 'error';
      if (result.outcome.kind === 'submitted') finalStatus = 'done';
      else if (result.outcome.kind === 'review') finalStatus = 'review';
      
      prog.status = finalStatus;
      sendAutofillStatus(finalStatus, prog);
      sendAgentProgress(progressPayload(finalStatus, prog.stepLabel));
    }

    if (result.outcome.kind === 'submitted') {
      sendStage('submitted');
      sendStage('application-complete');
    }
    return result;
  }

  // Fallback to legacy engine
  console.log("[APPLY]", "starting legacy engine");
  const adapter = getAdapterForUrlOrUniversal(url);
  return runEngineForAgent(adapter, job, {
    autoSubmit: isLinkedIn ? behavior.autoSubmitEasyApply : behavior.autoSubmitExternalApply,
    pauseAtReview: behavior.pauseAtReview,
  });
}

browser.runtime.onMessage.addListener(async (message: unknown) => {
  if (isContextDead()) return;
  if (!message || typeof message !== 'object' || !('type' in message)) return;
  const type = (message as { type: string }).type;
  console.log(`[MSG] content received: ${type}`, message);

  if (type === Msg.StartAutofill) {
    void (async () => {
      const current = await getEngine();
      if (!current) return;
      await current.start();
    })();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.PauseAutofill) {
    engine?.pause();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.ResumeAutofill) {
    engine?.resume();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.StopAutofill) {
    engine?.stop();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.ContinueAutofill) {
    void engine?.continueAfterReview();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.InspectToggle) {
    void openInspectorForPage();
    return Promise.resolve({ ok: true });
  }
  if (type === Msg.VerificationToggle) {
    void (async () => {
      const info = latestProgress ? buildVerificationInfo(latestProgress) : await buildVerificationInfoFromDetection();
      toggleVerificationPanel(() => info);
    })();
    return Promise.resolve({ ok: true });
  }
  if (type === AgentMsg.Collect) {
    return (async (): Promise<AgentCollectReply> => {
      try {
        const agentConfig = await loadAgentConfig();
        const maxJobs = agentConfig?.search?.maxJobsToCollect || 20;
        const base = new URL(location.href);
        console.log(`[COLLECT] starting page collection (maxJobs=${maxJobs})`);
        const { jobs, diagnostics } = await collectLinkedInPage(document, base, { scroll, wait }, {
          maxJobs,
          stableThreshold: 3,
          scrollWaitMs: 1500,
          firstCardTimeoutMs: 20000,
        });
        console.log(`[COLLECT] Collected ${jobs.length} jobs from ${location.href}`);
        console.log(`[COLLECT] Diagnostics: found=${diagnostics.cardsFound} parsed=${diagnostics.cardsParsed} rejected=${diagnostics.cardsRejected}`);
        return { ok: jobs.length > 0, jobs, error: jobs.length === 0 ? 'No jobs found on page' : undefined };
      } catch (error) {
        console.error('[COLLECT] Error:', error);
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  }
  if (type === AgentMsg.ApplyJob) {
    return (async (): Promise<AgentApplyJobReply> => {
      const { job } = message as unknown as { job: QueueItem };
      try {
        const start = Date.now();
        console.log(`[APPLY] content: applying job ${job.jobId} ${job.title ?? ''} @ ${job.company ?? ''}`);
        const result = await applyJobOnPage(job);
        const durationMs = Date.now() - start;
        const trace = getActiveTrace();
        trace?.msg('Content', 'Background', 'ApplyJob', result.outcome.kind, durationMs);
        console.log(`[APPLY] content: done -> ${result.outcome.kind} (${durationMs}ms)`);
        return { ok: true, result };
      } catch (error) {
        console.error('[APPLY] content: ERROR', error);
        const trace = getActiveTrace();
        trace?.msg('Content', 'Background', 'ApplyJob', error instanceof Error ? error.message : String(error));
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  }
  if (type === AgentMsg.DetectApply) {
    return (async (): Promise<AgentDetectApplyReply> => {
      const { job, timeoutMs } = message as unknown as { job?: QueueItem; timeoutMs?: number };
      try {
        console.log(`[DETECT] content: detecting apply method (timeout=${timeoutMs ?? 15000}ms)`);
        return await detectApplyOnPage(job, timeoutMs ?? 15000);
      } catch (error) {
        console.error('[DETECT] content: ERROR', error);
        return { ok: false, ready: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  }
  if (type === AgentMsg.ClickJobCard) {
    return (async (): Promise<AgentClickJobCardReply> => {
      const { jobId } = message as unknown as { jobId: string };
      try {
        console.log(`[CLICK] content: clicking job card ${jobId}`);
        return await clickJobCardOnPage(jobId);
      } catch (error) {
        console.error('[CLICK] content: ERROR', error);
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  }
  if (type === AgentMsg.CaptureSnapshot) {
    console.log('[SNAPSHOT] content: capturing DOM snapshot');
    return { ok: true, snapshot: captureDomSnapshot(document) } as AgentCaptureSnapshotReply;
  }
  if (type === AgentMsg.DebugSnapshot) {
    try {
      console.log('[DEBUGSURF] content: capturing debug surface');
      return { ok: true, ...debugSurfaceSnapshot() } as AgentDebugSnapshotReply;
    } catch (error) {
      console.error('[DEBUGSURF] content: ERROR', error);
      return { ok: false, error: error instanceof Error ? error.message : String(error) } as AgentDebugSnapshotReply;
    }
  }
  if (type === AgentMsg.DomDiagnostic) {
    return (async (): Promise<AgentDomDiagnosticReply> => {
      const { url } = message as unknown as { url?: string };
      if (url) {
        window.location.href = url;
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      try {
        const base = new URL(location.href);
        const selectorGroups = [
          { name: 'cardSelectors', selectors: ['li[data-occludable-job-id]', 'div[data-occludable-job-id]', 'li.jobs-search-results-list__item', 'li.job-card-container', 'li.base-card.base-search-card', 'li.job-search-card'] },
          { name: 'titleSelectors', selectors: ['.job-card-list__title', '.base-search-card__title', '.job-search-card__title'] },
          { name: 'companySelectors', selectors: ['.job-card-container__primary-description .artdeco-entity-lockup__subtitle', '.artdeco-entity-lockup__subtitle', '.base-search-card__subtitle', '.job-search-card__subtitle'] },
          { name: 'locationSelectors', selectors: ['.job-card-container__metadata-item', '.base-search-card__metadata .job-search-card__location', '.job-search-card__location', '.base-search-card__metadata'] },
          { name: 'easyApplyBadgeSelectors', selectors: ['.job-card-container__apply-method', '.job-card-container__apply-method-easy-apply', '.job-search-card__easy-apply-badge', '.jobs-search-card__easy-apply', 'span[title="Easy Apply"]', '[data-test-easy-apply-badge]'] },
        ];

        const counts: Record<string, Record<string, number>> = {};
        let totalCards = 0;
        for (const group of selectorGroups) {
          const groupCounts: Record<string, number> = {};
          for (const sel of group.selectors) {
            try {
              const elements = document.querySelectorAll(sel);
              groupCounts[sel] = elements.length;
              if (group.name === 'cardSelectors') totalCards = Math.max(totalCards, elements.length);
            } catch {
              groupCounts[sel] = 0;
            }
          }
          counts[group.name] = groupCounts;
        }

        return {
          ok: true,
          url: location.href,
          cardSelectors: counts.cardSelectors,
          titleSelectors: counts.titleSelectors,
          companySelectors: counts.companySelectors,
          locationSelectors: counts.locationSelectors,
          easyApplyBadgeSelectors: counts.easyApplyBadgeSelectors,
          totalCardsFound: totalCards,
        };
      } catch (error) {
        console.error('[DOMDIAG] content: ERROR', error);
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  }
  if (type === AgentMsg.Ping) {
    return Promise.resolve({ 
      ok: true,
      readyState: document.readyState,
      url: location.href,
      bodyExists: !!document.body,
      isLinkedIn: location.hostname.includes('linkedin.com')
    } as AgentPingReply);
  }
  if (type === AgentMsg.VerifySession) {
    return (async (): Promise<AgentVerifySessionReply> => {
      try {
        const result = detectLoginState(document, location.href, document.title);
        console.log(`[VERIFY] content: loggedIn=${result.loggedIn} reason=${result.reason} url=${location.href} title=${document.title}`);
        return {
          ok: true,
          loggedIn: result.loggedIn ?? false,
          reason: result.reason,
          url: result.url,
          title: result.title,
        };
      } catch (error) {
        console.error('[VERIFY] content: ERROR', error);
        return {
          ok: false,
          loggedIn: false,
          reason: `Session check error: ${error instanceof Error ? error.message : String(error)}`,
          url: location.href,
          title: document.title,
        };
      }
    })();
  }
});

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.shiftKey && (event.key === 'J' || event.key === 'j')) {
    event.preventDefault();
    void (async () => {
      const fields = await computeFields();
      toggleInspector(() => fields, () => engine?.getReport() ?? null);
    })();
  }
});

function startObserver(): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const observer = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (isContextDead()) {
        observer.disconnect();
        window.location.reload();
        return;
      }
      reportDetection();
    }, DEBOUNCE_MS);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    console.log(
    "[CONTENT START]",
    "url =", location.href,
    "frame =", window.top === window ? "TOP" : "IFRAME"
  );
    logger.info('content script loaded');
    reportDetection();
    startObserver();
  },
});
