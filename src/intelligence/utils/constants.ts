export const SCORING_WEIGHTS = {
  TEXT: 0.40,
  ARIA: 0.20,
  ROLE: 0.15,
  SELECTOR: 0.10,
  POSITION: 0.10,
  HISTORY: 0.05
} as const;

export const SCORING_THRESHOLDS = {
  MIN_CONFIDENCE: 0.5,
  HIGH_CONFIDENCE: 0.7,
  VERY_HIGH_CONFIDENCE: 0.85
} as const;

export const DEFAULT_TIMEOUTS = {
  SNAPSHOT: 5000,
  ELEMENT_WAIT: 5000,
  ACTION: 5000,
  NAVIGATION: 10000,
  VERIFICATION: 2000,
  RETRY_DELAY: 1000,
  MAX_RETRIES: 3
} as const;

export const MAX_ELEMENTS_IN_SNAPSHOT = 200;
export const MAX_ATTEMPTS_PER_ACTION = 3;
export const MAX_SNAPSHOT_RETRIES = 3;

export const DEFAULT_MIN_TEXT_LENGTH = 2;
export const DEFAULT_MAX_TEXT_LENGTH = 1000;
export const MAX_TEXT_SNAPSHOT_LENGTH = 200;

export const STORAGE_KEYS = {
  LEARNING: 'intelligence.learning',
  REPLAY: 'intelligence.replay',
  MEMORY: 'intelligence.memory',
  SETTINGS: 'intelligence.settings'
} as const;

export const INTENT_LABELS = {
  NAVIGATE_FORWARD: 'Navigate to next step',
  NAVIGATE_BACK: 'Go back to previous step',
  CANCEL_FLOW: 'Cancel current flow',
  SKIP_STEP: 'Skip current step',
  SUBMIT_FINAL: 'Submit final application',
  REVIEW_ENTRY: 'Review current entry',
  UPLOAD_DOCUMENT: 'Upload a document',
  UPLOAD_RESUME: 'Upload resume',
  UPLOAD_COVER_LETTER: 'Upload cover letter',
  UPLOAD_PORTFOLIO: 'Upload portfolio',
  REMOVE_ATTACHMENT: 'Remove an attached file',
  SELECT_FROM_LIST: 'Select from a dropdown or list',
  SEARCH_QUERY: 'Enter search query',
  FILTER_RESULTS: 'Filter search results',
  SAVE_PROGRESS: 'Save progress',
  CONFIRM_ACTION: 'Confirm an action',
  DISMISS_DIALOG: 'Dismiss a dialog or modal',
  AUTHENTICATE: 'Authenticate or log in',
  VIEW_DETAIL: 'View details',
  START_FLOW: 'Start a flow or process',
  QUICK_START_FLOW: 'Quickly start a flow',
  PROVIDE_FREE_TEXT_ANSWER: 'Provide a free-text answer',
  PROVIDE_YES_NO_ANSWER: 'Provide a yes/no answer',
  ACKNOWLEDGE_TERMS: 'Acknowledge terms and conditions'
} as const;

export const ERROR_CODES = {
  ELEMENT_NOT_FOUND: 'ELEMENT_NOT_FOUND',
  ELEMENT_NOT_VISIBLE: 'ELEMENT_NOT_VISIBLE',
  ELEMENT_DISABLED: 'ELEMENT_DISABLED',
  ACTION_FAILED: 'ACTION_FAILED',
  VERIFICATION_FAILED: 'VERIFICATION_FAILED',
  STATE_MISMATCH: 'STATE_MISMATCH',
  SNAPSHOT_FAILED: 'SNAPSHOT_FAILED',
  RECOVERY_FAILED: 'RECOVERY_FAILED',
  PLAN_FAILED: 'PLAN_FAILED',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED'
} as const;

export const BUTTON_ROLES = {
  PRIMARY_CTA: 'primary_cta',
  SECONDARY_ACTION: 'secondary_action',
  TERTIARY_LINK: 'tertiary_link_style_action',
  DESTRUCTIVE_ACTION: 'destructive_action',
  ICON_ONLY: 'icon_only_action'
} as const;

export const ELEMENT_INTERACTIVE_ROLES = [
  'button',
  'link',
  'checkbox',
  'radio',
  'switch',
  'slider',
  'tab',
  'menuitem',
  'option',
  'textbox',
  'combobox',
  'listbox',
  'spinbutton'
] as const;

export const ELEMENT_INTERACTIVE_TAGS = [
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label'
] as const;