import type { AppConfig, Profile, Templates, ResumeFile, AgentApplyResult, DetectedField } from '@/src/shared/types';
import { logger } from '@/src/intelligence/utils/logging';
import { detectFields } from '@/src/core/field-detector';
import { fillStep, uploadResumeVerified } from '@/src/core/field-mapper';
import { BASE_FIELD_DICTIONARY, applyFieldOverrides } from '@/src/core/field-dictionary';
import { loadFieldOverrides } from '@/src/core/overrides';
import { captureBrowserPerception, getPageSignature } from '@/src/core/ai/browser-perception';
import { withJitter } from '@/src/core/dom-scanner';
import { runAiDecision, logAiSkipped } from '@/src/core/ai/ai-decision';
import type { AIDecision } from '@/src/core/ai/ai-types';

export type StateMachineState = 'IN_PROGRESS' | 'FINAL_REVIEW' | 'APPLICATION_SUCCESS' | 'APPLICATION_ERROR' | 'MANUAL_INTERVENTION_REQUIRED';

export interface PlatformAdapter {
  getFields(): Element[];
  getPrimaryActionState(): StateMachineState;
  clickPrimaryAction(): Promise<void>;
  detectCompletionStatus(): Promise<StateMachineState>;
  getScope(): Element;
}

export interface EngineOptions {
  config: AppConfig;
  profile: Profile;
  templates: Templates;
  resumeFile: ResumeFile | null;
  adapter: PlatformAdapter;
  onStatusUpdate: (status: string) => void;
  onProgress?: (progress: any) => void;
}

export async function runCoreStateMachine(
  jobUrl: string,
  options: EngineOptions
): Promise<AgentApplyResult> {
  logger.info('[State Machine] Starting execution...');
  let stepCount = 0;
  let resumeUploaded = false;
  let totalFieldsFilled = 0;
  let lastSignature = '';
  let sameSignatureCount = 0;
  let lastAiSignature = '';
  let lastDecision: AIDecision | null = null;

  const overrides = await loadFieldOverrides();
  const dictionary = applyFieldOverrides(BASE_FIELD_DICTIONARY, overrides);

  while (true) {
    stepCount++;
    if (stepCount > 30) {
      logger.warn('[State Machine] Reached hard step limit (30)');
      return { platform: 'universal', outcome: { kind: 'failed', error: 'Exceeded maximum steps' } };
    }

    let scope: Element;
    try {
      scope = options.adapter.getScope();
    } catch (err) {
      logger.warn(`[State Machine] Scope error: ${err instanceof Error ? err.message : String(err)}`);
      return { platform: 'universal', outcome: { kind: 'failed', error: 'Modal scope not found' } };
    }

    // AI Observation Hook & Decision
    let decision: AIDecision | null = lastDecision;
    try {
      const perception = captureBrowserPerception(scope);
      const aiSig = getPageSignature(perception);
      if (aiSig !== lastAiSignature) {
        lastAiSignature = aiSig;
        decision = await runAiDecision(perception);
        lastDecision = decision;
      } else if (lastDecision) {
        await logAiSkipped(perception);
      }
    } catch (aiErr) {
      console.warn('[AI] Observation hook failed:', aiErr);
    }

    const controls = options.adapter.getFields();

    // Semantic AI Field Detection
    let fields: DetectedField[];
    if (decision && decision.fields) {
      const { mapFieldsWithAi } = await import('@/src/core/field-detector');
      fields = await mapFieldsWithAi(controls, decision, dictionary, overrides);
    } else {
      fields = await detectFields(controls, dictionary, overrides);
    }

    // Viewport Management & Input Abstraction
    await fillStep(
      fields,
      options.config,
      options.profile,
      options.templates,
      stepCount,
      { dryRun: options.config.dryRun, resume: options.resumeFile }
    );

    // Resume handling
    resumeUploaded = resumeUploaded || fields.some((f) => f.type === 'resume' && f.status === 'filled');
    if (!options.config.dryRun && options.resumeFile && !resumeUploaded) {
      const uploaded = await uploadResumeVerified(scope, options.resumeFile);
      if (uploaded) {
        resumeUploaded = true;
        logger.info(`[State Machine] Resume uploaded: ${options.resumeFile.name}`);
      }
    }

    // Abstract Action Mapping
    let state = options.adapter.getPrimaryActionState();
    let actionElement: Element | null = null;

    if (decision) {
      if (decision.pageState === 'SUCCESS' || decision.applicationComplete) {
        state = 'APPLICATION_SUCCESS';
      } else if (decision.pageState === 'VALIDATION_ERROR' || (decision.validationErrors && decision.validationErrors.length > 0)) {
        state = 'APPLICATION_ERROR';
      } else if (decision.needsUserInput || decision.primaryAction?.action === 'MANUAL_INTERVENTION') {
        state = 'MANUAL_INTERVENTION_REQUIRED';
      } else if (decision.pageState === 'REVIEW' || decision.pageState === 'SUBMIT' || decision.primaryAction?.action === 'SUBMIT' || decision.primaryAction?.action === 'REVIEW') {
        state = 'FINAL_REVIEW';
      } else {
        state = 'IN_PROGRESS';
      }

      if (decision.primaryAction?.elementId) {
        const { elementMap } = await import('@/src/core/ai/browser-perception');
        actionElement = elementMap.get(decision.primaryAction.elementId) ?? null;
      }
    }

    if (options.onProgress) {
      options.onProgress({
        status: 'filling',
        step: stepCount,
        totalSteps: 0,
        stepLabel: state,
        fieldsTotal: fields.length,
        fieldsFilled: fields.filter(f => f.status === 'filled').length,
        fieldsUnknown: fields.filter(f => f.type === 'unknown').length,
        resumeUploaded,
        reviewDetected: state === 'FINAL_REVIEW',
      });
    }

    const currentFilled = fields.filter(f => f.status === 'filled').length;
    totalFieldsFilled += currentFilled;

    let signature = lastSignature;
    try {
      const currentPerception = captureBrowserPerception(scope);
      signature = getPageSignature(currentPerception);
    } catch {
      signature = fields.map(f => `${f.label}-${f.type}`).join('|');
    }

    if (signature === lastSignature && signature.length > 0) {
      sameSignatureCount++;
    } else {
      lastSignature = signature;
      sameSignatureCount = 0;
    }

    if (sameSignatureCount >= 3) {
      logger.warn('[State Machine] Stuck loop detected (no progress). Pausing.');
      return { 
        platform: 'universal', 
        outcome: { 
          kind: 'pending', 
          reason: 'Stuck on the same page step. Action did not cause visible progress.', 
          action: { reason: 'STUCK_LOOP', fields: [] } 
        },
        fieldsFilled: totalFieldsFilled 
      };
    }

    const fieldsToAsk = fields.filter(f => f.fillable && (f.status === 'skipped' || f.status === 'error'));
    
    if (fieldsToAsk.length > 0) {
      const seen = new Set<string>();
      const pendingFields: any[] = [];
      for (const f of fieldsToAsk) {
        const label = f.label || f.element.getAttribute('aria-label') || 'Unknown Question';
        if (seen.has(label)) continue;
        seen.add(label);

        pendingFields.push({
          label,
          type: f.type,
          controlType: getControlType(f.element),
          options: getOptionsForControl(f.element),
        });
      }
      const labels = pendingFields.map(pf => pf.label);
      logger.warn(`[State Machine] Pausing for unfillable fields: ${labels.join(', ')}`);
      
      return { 
        platform: 'universal', 
        outcome: { 
          kind: 'pending', 
          reason: 'Cannot confidently answer all fields', 
          unknownFields: labels,
          action: {
            reason: 'UNKNOWN_FIELD',
            fields: pendingFields
          }
        },
        fieldsFilled: totalFieldsFilled 
      };
    }

    if (state === 'MANUAL_INTERVENTION_REQUIRED') {
      logger.warn('[State Machine] Manual intervention / Captcha detected');
      return { 
        platform: 'universal', 
        outcome: { 
          kind: 'pending', 
          reason: 'Captcha or manual intervention required',
          action: { reason: 'CAPTCHA', fields: [] }
        } 
      };
    }

    if (state === 'APPLICATION_ERROR') {
      logger.warn('[State Machine] Form validation error detected. Pausing for user.');
      return { 
        platform: 'universal', 
        outcome: { 
          kind: 'pending', 
          reason: 'Form validation error. Please review the page.',
          action: { reason: 'VALIDATION', fields: [] }
        } 
      };
    }

    // Click the abstract primary action (Next/Review/Submit)
    if (!options.config.dryRun) {
      if (actionElement && actionElement instanceof HTMLElement) {
        logger.info(`[State Machine] Clicking AI-designated primary action button`);
        actionElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await new Promise(r => setTimeout(r, 100));
        actionElement.click();
        await new Promise(r => setTimeout(r, withJitter(1500, 500)));
      } else {
        await options.adapter.clickPrimaryAction();
      }
    } else {
      logger.info(`[State Machine] Dry Run: would click primary button. Stopping here.`);
      return { platform: 'universal', outcome: { kind: 'review' } };
    }

    // Check post-submit completion
    if (state === 'FINAL_REVIEW') {
      const completion = await options.adapter.detectCompletionStatus();
      if (completion === 'APPLICATION_SUCCESS') {
        return { platform: 'universal', outcome: { kind: 'submitted' }, fieldsFilled: totalFieldsFilled };
      } else if (completion === 'MANUAL_INTERVENTION_REQUIRED') {
        return { platform: 'universal', outcome: { kind: 'pending', reason: 'Captcha detected post-submission' }, fieldsFilled: totalFieldsFilled };
      } else {
         logger.error(`[State Machine] Post-submit status was ${completion}`);
         return { platform: 'universal', outcome: { kind: 'failed', error: `Submission failed with status: ${completion}` }, fieldsFilled: totalFieldsFilled };
      }
    }
  }

}

function getControlType(el: Element): string {
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el instanceof HTMLSelectElement) {
    return el.multiple ? 'multiselect' : 'select';
  }
  if (el instanceof HTMLInputElement) {
    const t = el.type || 'text';
    if (t === 'checkbox') return 'checkbox';
    if (t === 'radio') return 'radio';
    if (t === 'file') return 'file';
    if (t === 'number') return 'number';
    if (t === 'date') return 'date';
    if (t === 'email') return 'email';
    if (t === 'tel') return 'tel';
  }
  
  // Custom controls detection
  const role = el.getAttribute('role');
  const ariaHasPopup = el.getAttribute('aria-haspopup');
  const className = (el.className && typeof el.className === 'string') ? el.className.toLowerCase() : '';
  const parent = el.parentElement;
  const parentCls = (parent?.className && typeof parent.className === 'string') ? parent.className.toLowerCase() : '';
  const container = el.closest('[class*="select"], [class*="dropdown"], [class*="combobox"], [class*="picker"]');
  const containerCls = (container?.className && typeof container.className === 'string') ? container.className.toLowerCase() : '';

  if (
    role === 'combobox' || 
    ariaHasPopup === 'listbox' || 
    className.includes('select') || 
    parentCls.includes('select') || 
    containerCls.includes('select') ||
    className.includes('combobox') ||
    containerCls.includes('combobox')
  ) {
    if (
      className.includes('multi') || 
      parentCls.includes('multi') || 
      containerCls.includes('multi') ||
      el.hasAttribute('multiple') ||
      el.getAttribute('aria-multiselectable') === 'true'
    ) {
      return 'multiselect';
    }
    if (role === 'combobox') {
      return 'combobox';
    }
    return 'custom-select';
  }
  
  if (el instanceof HTMLInputElement) {
    return el.type || 'text';
  }
  return 'text';
}

function getOptionsForControl(el: Element): string[] {
  const options: string[] = [];
  
  if (el instanceof HTMLSelectElement) {
    return Array.from(el.options)
      .map(o => o.textContent?.trim() || '')
      .filter(Boolean);
  }

  // Radio button group options
  if (el instanceof HTMLInputElement && el.type === 'radio') {
    const name = el.getAttribute('name');
    if (name) {
      const scope = el.closest('form') || el.closest('div[role="dialog"]') || el.closest('.jobs-easy-apply-modal') || document;
      const radios = Array.from(scope.querySelectorAll(`input[type="radio"][name="${name}"]`));
      for (const r of radios) {
        const id = r.getAttribute('id');
        const forLabel = id ? scope.querySelector(`label[for="${id}"]`) : null;
        const text = forLabel?.textContent?.trim() || r.closest('label')?.textContent?.trim() || r.getAttribute('value') || '';
        if (text) options.push(text);
      }
    }
  }

  // Custom dropdowns
  const parent = el.parentElement;
  if (parent) {
    const nativeSelect = parent.querySelector('select');
    if (nativeSelect) {
      return Array.from(nativeSelect.options)
        .map(o => o.textContent?.trim() || '')
        .filter(Boolean);
    }
  }

  const ariaOwns = el.getAttribute('aria-owns') || el.getAttribute('aria-controls');
  if (ariaOwns) {
    const listbox = document.getElementById(ariaOwns);
    if (listbox) {
      const opts = Array.from(listbox.querySelectorAll('[role="option"], option, li'));
      for (const opt of opts) {
        const text = opt.textContent?.trim();
        if (text) options.push(text);
      }
    }
  }
  
  const container = el.closest('[class*="select"], [class*="dropdown"], [class*="combobox"]');
  if (container) {
    const opts = Array.from(container.querySelectorAll('[role="option"], [class*="option"], li'));
    for (const opt of opts) {
      const text = opt.textContent?.trim();
      if (text) options.push(text);
    }
  }
  
  return Array.from(new Set(options)).filter(Boolean);
}
