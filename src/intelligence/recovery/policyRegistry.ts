import type { RecoveryPolicy, FailureContext, RecoveryStep, RecoveryResult, RecoveryPolicyConfig, FailureTrigger } from '../models/Recovery';
import { PageState } from '../models/State';
import type { SessionMemory } from '../models/Memory';
import type { PageSnapshot } from '../models/Snapshot';
import { capturePageSnapshot } from '../snapshot/pageSnapshot';
import { logger } from '../utils/logging';

export interface PolicyRegistryOptions {
  policies?: RecoveryPolicy[];
}

export class PolicyRegistry {
  private policies: RecoveryPolicy[];

  constructor(options: PolicyRegistryOptions = {}) {
    this.policies = options.policies || this.buildDefaultPolicies();
  }

  getPolicies(): RecoveryPolicy[] {
    return [...this.policies].sort((a, b) => a.priority - b.priority);
  }

  findPolicies(failure: FailureContext): RecoveryPolicy[] {
    return this.getPolicies().filter(policy => {
      const matchesTrigger = this.triggerMatches(policy.trigger, failure.trigger);
      if (!matchesTrigger) return false;

      try {
        return policy.conditions(failure, failure.memory);
      } catch {
        return true;
      }
    });
  }

  addPolicy(policy: RecoveryPolicy): void {
    this.policies.push(policy);
  }

  removePolicy(policyId: string): void {
    this.policies = this.policies.filter(p => p.id !== policyId);
  }

  clear(): void {
    this.policies = [];
  }

  private triggerMatches(expected: FailureTrigger, actual: FailureTrigger): boolean {
    if (expected.type !== actual.type) return false;

    if (expected.intent && expected.intent !== actual.intent) return false;
    if (expected.state && expected.state !== actual.state) return false;

    return true;
  }

  private buildDefaultPolicies(): RecoveryPolicy[] {
    return [
      {
        id: 'retry-once',
        name: 'Retry action once',
        trigger: { type: 'element_not_found' },
        conditions: (failure) => failure.attemptNumber < 2,
        steps: [
          { action: 'rebuild_snapshot' },
          { action: 'retry', params: { maxAttempts: 1 } }
        ],
        maxAttempts: 2,
        cooldownMs: 500,
        priority: 1
      },
      {
        id: 'reopen-modal',
        name: 'Reopen modal if closed',
        trigger: { type: 'modal_disappeared' },
        conditions: () => true,
        steps: [
          { action: 'rebuild_snapshot' },
          { action: 'reopen_modal' }
        ],
        maxAttempts: 2,
        cooldownMs: 1000,
        priority: 2
      },
      {
        id: 'retry-navigation',
        name: 'Retry navigation',
        trigger: { type: 'navigation_failed' },
        conditions: (failure) => failure.attemptNumber < 3,
        steps: [
          { action: 'wait', params: { ms: 1500 } },
          { action: 'retry' }
        ],
        maxAttempts: 3,
        cooldownMs: 1500,
        priority: 3
      },
      {
        id: 'handle-session-expired',
        name: 'Handle session expiration',
        trigger: { type: 'session_expired' },
        conditions: () => true,
        steps: [
          { action: 'refresh_page' },
          { action: 'relogin' }
        ],
        maxAttempts: 1,
        cooldownMs: 2000,
        priority: 4
      },
      {
        id: 'handle-unexpected-state',
        name: 'Handle unexpected state',
        trigger: { type: 'unexpected_state' },
        conditions: () => true,
        steps: [
          { action: 'rebuild_snapshot' },
          { action: 'switch_strategy' }
        ],
        maxAttempts: 2,
        cooldownMs: 1000,
        priority: 5
      },
      {
        id: 'handle-verification-failed',
        name: 'Handle verification failure',
        trigger: { type: 'verification_failed' },
        conditions: (failure) => failure.attemptNumber < 3,
        steps: [
          { action: 'wait', params: { ms: 1000 } },
          { action: 'rebuild_snapshot' },
          { action: 'retry' }
        ],
        maxAttempts: 3,
        cooldownMs: 1000,
        priority: 6
      },
      {
        id: 'handle-validation-error',
        name: 'Handle validation error',
        trigger: { type: 'validation_error' },
        conditions: () => true,
        steps: [
          { action: 'switch_strategy' }
        ],
        maxAttempts: 1,
        cooldownMs: 500,
        priority: 7
      },
      {
        id: 'dismiss-overlay',
        name: 'Dismiss blocking overlay',
        trigger: { type: 'blocked_by_overlay' },
        conditions: () => true,
        steps: [
          { action: 'dismiss_overlay' },
          { action: 'retry' }
        ],
        maxAttempts: 2,
        cooldownMs: 500,
        priority: 8
      }
    ];
  }
}

export function createPolicyRegistry(options?: PolicyRegistryOptions): PolicyRegistry {
  return new PolicyRegistry(options);
}