export interface PerceptionPage {
  url: string;
  hostname: string;
  title: string;
}

export interface PerceptionDialog {
  visible: boolean;
  title: string;
  text?: string;
}

export interface PerceptionField {
  id: string; // Temporary ID (e.g., ai-field-0, ai-field-1)
  label: string;
  controlType: string; // e.g. text, textarea, select, checkbox, radio, combobox, listbox, file, custom
  type?: string; // HTML input type attribute
  placeholder?: string;
  ariaLabel?: string;
  required: boolean;
  disabled: boolean;
  filled: boolean;
  options?: string[];
}

export interface PerceptionButton {
  id: string; // Temporary ID (e.g., ai-button-0, ai-button-1)
  text: string;
  ariaLabel?: string;
  type?: string;
  disabled: boolean;
}

export interface PerceptionValidationError {
  text: string;
}

export interface BrowserPerception {
  page: PerceptionPage;
  dialog: PerceptionDialog;
  fields: PerceptionField[];
  buttons: PerceptionButton[];
  validationErrors: PerceptionValidationError[];
}

export type PageState = 'FORM' | 'REVIEW' | 'SUBMIT' | 'SUCCESS' | 'VALIDATION_ERROR' | 'UNKNOWN';
export type DecisionAction = 'NONE' | 'FILL_FIELD' | 'NEXT' | 'CONTINUE' | 'REVIEW' | 'SUBMIT' | 'DISMISS' | 'WAIT' | 'MANUAL_INTERVENTION';

export interface DecisionField {
  id: string;
  label: string;
  semanticType: string;
  controlType: string;
  status: 'needs_answer' | 'filled';
  confidence: number;
}

export interface DecisionPrimaryAction {
  elementId: string | null;
  action: DecisionAction;
  confidence: number;
}

export interface AIDecision {
  pageState: PageState;
  fields: DecisionField[];
  primaryAction: DecisionPrimaryAction;
  validationErrors: string[];
  needsUserInput: boolean;
  applicationComplete: boolean;
  reasoning: string[];
}
