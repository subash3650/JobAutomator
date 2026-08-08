import type { ElementSnapshot, PageMetadata } from '../models/Snapshot';
import { getAriaRole, getAriaStates, getAccessibleName, getAccessibleDescription } from '../utils/domUtils';

export interface AccessibilityAnalysis {
  role: string;
  name: string;
  description: string;
  states: Record<string, string>;
  isFocusable: boolean;
  keyboardOperable: boolean;
  hasValidLabel: boolean;
}

const ROLE_LABEL_TAGS: Record<string, string[]> = {
  'textbox': ['input[type="text"]', 'input:not([type])', 'textarea'],
  'button': ['button'],
  'link': ['a[href]'],
  'checkbox': ['input[type="checkbox"]'],
  'radio': ['input[type="radio"]'],
  'combobox': ['select', 'input[role="combobox"]'],
  'listbox': ['select'],
  'slider': ['input[type="range"]'],
  'switch': ['button[role="switch"]'],
  'tab': ['[role="tab"]']
};

export function analyzeAccessibility(element: Element): AccessibilityAnalysis {
  const role = getAriaRole(element);
  const name = getAccessibleName(element);
  const description = getAccessibleDescription(element);
  const states = getAriaStates(element);

  const isFocusable =
    element.hasAttribute('tabindex') ||
    element.getAttribute('role') === 'button' ||
    isNativelyFocusable(element);

  const keyboardOperable =
    isFocusable ||
    element.hasAttribute('onkeydown') ||
    element.hasAttribute('onkeyup') ||
    element.hasAttribute('onclick');

  const hasValidLabel = name.length > 0 || !requiresLabel(role);

  return {
    role,
    name,
    description,
    states,
    isFocusable,
    keyboardOperable,
    hasValidLabel
  };
}

export function analyzeAccessibilityTree(elements: ElementSnapshot[]): {
  violations: Array<{ elementId: string; issue: string }>;
  focusableCount: number;
  labeledCount: number;
  unlabeledCount: number;
} {
  const violations: Array<{ elementId: string; issue: string }> = [];
  let focusableCount = 0;
  let labeledCount = 0;
  let unlabeledCount = 0;

  for (const el of elements) {
    if (requiresLabel(el.ariaRole) && !el.accessibleName) {
      violations.push({ elementId: el.id, issue: `Missing accessible name for ${el.ariaRole}` });
      unlabeledCount++;
    } else {
      labeledCount++;
    }

    if (el.ariaRole === 'textbox' && el.tagName === 'input') {
      focusableCount++;
    }

    if (el.ariaRole === 'button') {
      focusableCount++;
    }
  }

  return { violations, focusableCount, labeledCount, unlabeledCount };
}

function requiresLabel(role: string): boolean {
  return [
    'textbox',
    'combobox',
    'listbox',
    'checkbox',
    'radio',
    'slider',
    'switch',
    'spinbutton',
    'searchbox'
  ].includes(role);
}

function isNativelyFocusable(element: Element): boolean {
  const tagName = element.tagName.toLowerCase();
  const type = element instanceof HTMLInputElement ? element.type : '';

  if (['a', 'button'].includes(tagName)) {
    return tagName === 'a' ? element.hasAttribute('href') : true;
  }

  if (['input', 'select', 'textarea'].includes(tagName)) {
    return !element.hasAttribute('disabled') && type !== 'hidden';
  }

  return element.hasAttribute('contenteditable');
}

export function getLabelSource(el: ElementSnapshot): 'aria-label' | 'aria-labelledby' | 'native' | 'placeholder' | 'text' | 'none' {
  if (el.ariaLabel) return 'aria-label';
  if (el.attributes['aria-labelledby']) return 'aria-labelledby';
  if (el.attributes['for'] || el.tagName === 'label') return 'native';
  if (el.attributes['placeholder']) return 'placeholder';
  if (el.text) return 'text';
  return 'none';
}

export function getAccessibleLabel(
  element: ElementSnapshot,
  domElement?: Element
): string {
  if (element.accessibleName) return element.accessibleName;
  if (element.ariaLabel) return element.ariaLabel;
  if (domElement) return getAccessibleName(domElement);
  return element.text || '';
}