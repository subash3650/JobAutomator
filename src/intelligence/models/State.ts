export enum PageState {
  UNKNOWN = 'unknown',
  LOADING = 'loading',
  CONTENT_RENDERED = 'content_rendered',
  FORM_ACTIVE = 'form_active',
  MODAL_OPEN = 'modal_open',
  PENDING = 'pending',
  VALIDATION_ERROR = 'validation_error',
  BLOCKING_STATE = 'blocking_state',
  SUCCESS = 'success',
  EMPTY_STATE = 'empty_state',
  SEARCH_PAGE = 'search_page',
  JOB_PAGE = 'job_page',
  APPLICATION_MODAL = 'application_modal',
  UPLOAD_RESUME = 'upload_resume',
  QUESTION_PAGE = 'question_page',
  REVIEW = 'review',
  SUBMIT = 'submit',
  LOGIN = 'login',
}

export interface StateContext {
  currentState: PageState;
  previousState: PageState | null;
  confidence: number;
  signals: StateSignal[];
  timestamp: number;
}

export interface StateSignal {
  type: 'skeleton_loader' | 'aria_busy' | 'progressbar' | 'dialog' | 'form_field' | 'aria_invalid' | 'alert' | 'stepper' | 'url_pattern' | 'content_stable';
  present: boolean;
  details?: string;
}

export interface StateTransition {
  from: PageState | '*';
  to: PageState;
  trigger: 'click' | 'navigate' | 'modal_open' | 'modal_close' | 'form_submit' | 'timeout' | 'validation_pass' | 'validation_fail' | 'content_stable' | 'auth_wall';
  conditions?: (snapshot: PageSnapshot, memory: SessionMemory) => boolean;
}

export const STATE_TRANSITIONS: StateTransition[] = [
  { from: PageState.LOADING, to: PageState.CONTENT_RENDERED, trigger: 'content_stable' },
  { from: PageState.CONTENT_RENDERED, to: PageState.FORM_ACTIVE, trigger: 'click', conditions: (s) => s.metadata.hasFormFields },
  { from: PageState.CONTENT_RENDERED, to: PageState.MODAL_OPEN, trigger: 'modal_open', conditions: (s) => s.metadata.hasModal },
  { from: PageState.FORM_ACTIVE, to: PageState.PENDING, trigger: 'click', conditions: (s, m) => getLastActionIntent(m) === 'NAVIGATE_FORWARD' || getLastActionIntent(m) === 'SUBMIT_FINAL' },
  { from: PageState.PENDING, to: PageState.FORM_ACTIVE, trigger: 'validation_pass', conditions: (s) => s.metadata.hasFormFields && !s.metadata.hasValidationErrors },
  { from: PageState.PENDING, to: PageState.VALIDATION_ERROR, trigger: 'validation_fail', conditions: (s) => s.metadata.hasValidationErrors },
  { from: PageState.FORM_ACTIVE, to: PageState.MODAL_OPEN, trigger: 'modal_open', conditions: (s) => s.metadata.hasModal },
  { from: PageState.PENDING, to: PageState.SUCCESS, trigger: 'form_submit', conditions: (s) => s.metadata.isTerminalState },
  { from: '*', to: PageState.BLOCKING_STATE, trigger: 'auth_wall', conditions: (s) => s.metadata.hasAuthWall },
  { from: PageState.MODAL_OPEN, to: PageState.CONTENT_RENDERED, trigger: 'modal_close', conditions: (s) => !s.metadata.hasModal },
  { from: PageState.SEARCH_PAGE, to: PageState.JOB_PAGE, trigger: 'click', conditions: (s) => s.metadata.hasJobDetails },
  { from: PageState.JOB_PAGE, to: PageState.APPLICATION_MODAL, trigger: 'click', conditions: (s) => s.metadata.hasEasyApplyModal },
  { from: PageState.APPLICATION_MODAL, to: PageState.UPLOAD_RESUME, trigger: 'modal_open', conditions: (s) => s.metadata.hasFileInput },
  { from: PageState.UPLOAD_RESUME, to: PageState.QUESTION_PAGE, trigger: 'click', conditions: (s) => s.metadata.hasTextarea },
  { from: PageState.UPLOAD_RESUME, to: PageState.REVIEW, trigger: 'click', conditions: (s) => s.metadata.hasReviewButton },
  { from: PageState.QUESTION_PAGE, to: PageState.REVIEW, trigger: 'click', conditions: (s) => s.metadata.hasReviewButton },
  { from: PageState.REVIEW, to: PageState.SUBMIT, trigger: 'click', conditions: (s) => s.metadata.hasSubmitButton },
  { from: PageState.SUBMIT, to: PageState.SUCCESS, trigger: 'form_submit' },
  { from: PageState.APPLICATION_MODAL, to: PageState.JOB_PAGE, trigger: 'modal_close' },
];

function getLastActionIntent(memory: SessionMemory): string {
  const last = memory.actionHistory[memory.actionHistory.length - 1];
  return last ? last.intent : '';
}

import type { PageSnapshot } from './Snapshot';
import type { SessionMemory } from './Memory';