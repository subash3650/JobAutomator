import { GenericAdapter } from './generic-adapter';
import type { StateMachineState } from '@/src/core/state-machine/engine';

export class IndeedAdapter extends GenericAdapter {
  override getScope(): Element {
    return document.querySelector('#ia-container, form') ?? super.getScope();
  }

  override getPrimaryActionState(): StateMachineState {
    const scope = this.getScope();
    const error = scope.querySelector('.icl-TextInput-error, .error, [class*="error"]');
    if (error) return 'APPLICATION_ERROR';
    return super.getPrimaryActionState();
  }
}
export default IndeedAdapter;
