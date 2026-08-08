export interface PageSnapshot {
  id: string;
  timestamp: number;
  url: string;
  title: string;
  visibleText: string;
  pageState: PageState;
  elements: ElementSnapshot[];
  metadata: PageMetadata;
  viewport: ViewportInfo;
}

export interface ElementSnapshot {
  id: string;
  tagName: string;
  text: string;
  ariaLabel: string;
  ariaRole: string;
  attributes: Record<string, string>;
  boundingBox: BoundingBox | null;
  visible: boolean;
  enabled: boolean;
  focused: boolean;
  parentId: string | null;
  childrenIds: string[];
  computedStyle?: ComputedStyleInfo;
  inAccessibilityTree: boolean;
  accessibleName: string;
  accessibleDescription: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ComputedStyleInfo {
  color?: string;
  backgroundColor?: string;
  fontSize?: string;
  fontWeight?: string;
  display?: string;
  visibility?: string;
  opacity?: string;
  position?: string;
  zIndex?: string;
  borderColor?: string;
  borderWidth?: string;
}

export interface ViewportInfo {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  devicePixelRatio: number;
}

export interface PageMetadata {
  hasModal: boolean;
  hasEasyApplyModal: boolean;
  hasJobDetails: boolean;
  isJobClosed: boolean;
  hasFormFields: boolean;
  hasValidationErrors: boolean;
  hasFileInput: boolean;
  hasTextarea: boolean;
  hasReviewButton: boolean;
  hasSubmitButton: boolean;
  hasNextButton: boolean;
  hasAuthWall: boolean;
  isTerminalState: boolean;
  stepperPresent: boolean;
  stepperCurrentStep: number | null;
  stepperTotalSteps: number | null;
  loadingIndicators: number;
  formFieldsCount: number;
  interactiveElementsCount: number;
}

import { PageState } from './State';