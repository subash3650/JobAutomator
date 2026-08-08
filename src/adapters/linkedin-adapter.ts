import type { PlatformAdapter, StateMachineState } from '@/src/core/state-machine/engine';
import { scanControls, findScope, withJitter, findPrimaryActionButton } from '@/src/core/dom-scanner';

export class LinkedInAdapter implements PlatformAdapter {
  private scope: Element | null = null;

  getScope(): Element {
    const modal = document.querySelector('.jobs-easy-apply-modal');
    if (!modal) {
      throw new Error('Easy Apply modal (.jobs-easy-apply-modal) is not present in DOM');
    }
    this.scope = modal;
    return this.scope;
  }

  getFields(): Element[] {
    const scope = this.getScope();
    return scanControls(scope);
  }

  getPrimaryActionState(): StateMachineState {
    const modal = document.querySelector('.jobs-easy-apply-modal');
    if (!modal) {
      console.warn('[LinkedInAdapter] Cannot determine action state: Easy Apply modal is missing');
      return 'MANUAL_INTERVENTION_REQUIRED';
    }
    const scope = modal;

    const captcha = document.querySelector('#captcha-internal');
    if (captcha) return 'MANUAL_INTERVENTION_REQUIRED';

    const errorFeedback = scope.querySelector('.artdeco-inline-feedback--error');
    if (errorFeedback) return 'APPLICATION_ERROR';

    const action = findPrimaryActionButton(scope);
    if (action) {
      if (action.kind === 'submit') {
        return 'FINAL_REVIEW';
      }
      return 'IN_PROGRESS';
    }

    return 'IN_PROGRESS';
  }

  async clickPrimaryAction(): Promise<void> {
    const scope = this.getScope();
    const action = findPrimaryActionButton(scope);

    if (action) {
      const el = action.element;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise(r => setTimeout(r, 100)); // wait for scroll
      el.click();
      await new Promise(r => setTimeout(r, withJitter(1500, 500))); // wait for network
    } else {
      throw new Error('Primary action button not found');
    }
  }

  async dismissPostApplyDialogs(): Promise<boolean> {
    const dialogs = Array.from(document.querySelectorAll('.artdeco-modal, [role="dialog"]'));
    const dismissKeywords = ['not now', 'no thanks', 'skip', 'maybe later', 'close', 'dismiss', 'done'];
    const headerKeywords = [
      'update your profile',
      'update profile',
      'complete profile',
      'improve profile',
      'keep profile updated',
      'help recruiters find you'
    ];

    for (const dialog of dialogs) {
      const text = dialog.textContent?.toLowerCase() ?? '';
      const hasHeader = headerKeywords.some(hk => text.includes(hk));
      
      if (hasHeader || text.includes('successfully applied') || text.includes('application submitted') || text.includes('save your application')) {
        const dismissIcon = dialog.querySelector('button.artdeco-modal__dismiss, button[aria-label="Dismiss"], button[aria-label="Close"]');
        if (dismissIcon && dismissIcon instanceof HTMLElement) {
          dismissIcon.click();
          await new Promise(r => setTimeout(r, 1000));
          return true;
        }

        const buttons = Array.from(dialog.querySelectorAll('button'));
        const dismissBtn = buttons.find(b => {
          const btnText = b.textContent?.trim().toLowerCase() ?? '';
          const ariaLabel = b.getAttribute('aria-label')?.trim().toLowerCase() ?? '';
          return dismissKeywords.some(dk => btnText === dk || btnText.includes(dk) || ariaLabel.includes(dk));
        });
        
        if (dismissBtn) {
          dismissBtn.click();
          await new Promise(r => setTimeout(r, 1000));
          return true;
        }
      }
    }
    return false;
  }

  async detectCompletionStatus(): Promise<StateMachineState> {
    const maxWaitMs = 10000;
    const intervalMs = 500;
    const iterations = maxWaitMs / intervalMs;

    for (let i = 0; i < iterations; i++) {
      const postApplyDismiss = document.querySelector('button[aria-label="Dismiss"]');
      const successHeader = document.querySelector('h2#post-apply-modal');
      const successBanner = Array.from(document.querySelectorAll('.artdeco-modal__header, .artdeco-modal')).find(el => 
        el.textContent?.toLowerCase().includes('successfully applied') || 
        el.textContent?.toLowerCase().includes('application submitted') ||
        el.textContent?.toLowerCase().includes('application is sent')
      );

      const dismissed = await this.dismissPostApplyDialogs();
      if (dismissed || postApplyDismiss || successHeader || successBanner) {
        const closeBtn = (postApplyDismiss || 
          Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim().toLowerCase() === 'done')
        ) as HTMLElement | null;
        if (closeBtn) {
          try { closeBtn.click(); } catch {}
        }
        return 'APPLICATION_SUCCESS';
      }

      const appliedBadge = document.querySelector('.jobs-srp-left-rail__list-item--selected .jobs-applied-state, .jobs-details__top-card-subtitle .jobs-applied-state');
      if (appliedBadge) {
        return 'APPLICATION_SUCCESS';
      }

      const captcha = document.querySelector('#captcha-internal');
      if (captcha) return 'MANUAL_INTERVENTION_REQUIRED';

      const modal = document.querySelector('.jobs-easy-apply-modal');
      if (modal) {
        const errorFeedback = modal.querySelector('.artdeco-inline-feedback--error');
        if (errorFeedback) return 'APPLICATION_ERROR';
      }

      await new Promise(r => setTimeout(r, intervalMs));
    }

    const appliedBadgeFinal = document.querySelector('.jobs-srp-left-rail__list-item--selected .jobs-applied-state, .jobs-details__top-card-subtitle .jobs-applied-state');
    if (appliedBadgeFinal) {
      return 'APPLICATION_SUCCESS';
    }

    return 'APPLICATION_ERROR';
  }

}
