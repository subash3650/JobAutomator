import type { PlatformAdapter, StateMachineState } from '@/src/core/state-machine/engine';
import { scanControls, findPrimaryActionButton, isVisible } from '@/src/core/dom-scanner';

export class GenericAdapter implements PlatformAdapter {
  getScope(): Element {
    const form = document.querySelector('form');
    if (form) return form;
    const dialog = document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]');
    if (dialog && isVisible(dialog)) return dialog;
    return document.body;
  }

  getFields(): Element[] {
    return scanControls(this.getScope());
  }

  getPrimaryActionState(): StateMachineState {
    const scope = this.getScope();
    const error = scope.querySelector('.error, [class*="error"], [class*="invalid"], [aria-invalid="true"]');
    if (error && isVisible(error)) {
      return 'APPLICATION_ERROR';
    }

    const action = findPrimaryActionButton(scope);
    if (action) {
      if (action.kind === 'submit') {
        return 'FINAL_REVIEW';
      }
    }
    return 'IN_PROGRESS';
  }

  async clickPrimaryAction(): Promise<void> {
    const scope = this.getScope();
    const action = findPrimaryActionButton(scope);
    if (action) {
      action.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise(r => setTimeout(r, 100));
      action.element.click();
      await new Promise(r => setTimeout(r, 1500));
    } else {
      throw new Error('Primary action button not found');
    }
  }

  async detectCompletionStatus(): Promise<StateMachineState> {
    const maxWaitMs = 10000;
    const intervalMs = 500;
    const iterations = maxWaitMs / intervalMs;

    const successKeywords = [
      'successfully applied', 'application submitted', 'application is sent',
      'thank you for applying', 'thank you for your interest', 'your application has been received',
      'received your application', 'applied!'
    ];

    for (let i = 0; i < iterations; i++) {
      const text = document.body.textContent?.toLowerCase() ?? '';
      if (successKeywords.some(kw => text.includes(kw))) {
        return 'APPLICATION_SUCCESS';
      }
      await new Promise(r => setTimeout(r, intervalMs));
    }

    return 'APPLICATION_ERROR';
  }
}
export default GenericAdapter;
