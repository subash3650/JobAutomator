import { GenericAdapter } from './generic-adapter';
import type { StateMachineState } from '@/src/core/state-machine/engine';

export class WorkdayAdapter extends GenericAdapter {
  override getScope(): Element {
    return document.querySelector('[data-automation-id="workday-application-container"], form') ?? super.getScope();
  }

  override getPrimaryActionState(): StateMachineState {
    const scope = this.getScope();
    const error = scope.querySelector('[data-automation-id="error-banner"], .error, [class*="error-message"]');
    if (error) return 'APPLICATION_ERROR';
    return super.getPrimaryActionState();
  }
}
export default WorkdayAdapter;
