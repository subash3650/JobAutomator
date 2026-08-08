import { GenericAdapter } from './generic-adapter';
import type { StateMachineState } from '@/src/core/state-machine/engine';

export class GreenhouseAdapter extends GenericAdapter {
  override getScope(): Element {
    return document.querySelector('form#application_form') ?? super.getScope();
  }

  override getPrimaryActionState(): StateMachineState {
    const scope = this.getScope();
    const error = scope.querySelector('.field-error, .error');
    if (error) return 'APPLICATION_ERROR';
    return super.getPrimaryActionState();
  }
}
export default GreenhouseAdapter;
