import type { ElementSnapshot } from '../models/Snapshot';
import { IntentDetector } from './intentDetector';
import type { IntentDetectionResult } from './intentDetector';
import { getAriaRole } from '../utils/domUtils';
import { logger } from '../utils/logging';

export type ElementCategory =
  | 'button'
  | 'link'
  | 'input'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'file'
  | 'dialog'
  | 'form'
  | 'nav'
  | 'list'
  | 'other';

export interface ElementClassification {
  elementId: string;
  category: ElementCategory;
  role: string;
  intent: IntentDetectionResult | null;
  isInteractive: boolean;
  isFormControl: boolean;
  isContainer: boolean;
  labels: string[];
  confidence: number;
}

export class ElementClassifier {
  private intentDetector: IntentDetector;

  constructor() {
    this.intentDetector = new IntentDetector();
  }

  classify(element: ElementSnapshot): ElementClassification {
    const category = this.inferCategory(element);
    const role = this.inferRole(element);
    const intent = this.isActionable(category) ? this.intentDetector.detect(element) : null;

    const isInteractive = this.isInteractiveElement(category);
    const isFormControl = ['input', 'textarea', 'select', 'checkbox', 'radio', 'file'].includes(category);
    const isContainer = ['form', 'nav', 'list', 'dialog'].includes(category);

    const labels = this.extractLabels(element);

    const confidence = intent ? intent.bestScore : this.computeBaseConfidence(category);

    logger.debug(`Classified element ${element.id} as ${category} (${role})`, {
      intent: intent?.bestIntent || 'none',
      confidence: confidence.toFixed(2)
    });

    return {
      elementId: element.id,
      category,
      role,
      intent,
      isInteractive,
      isFormControl,
      isContainer,
      labels,
      confidence
    };
  }

  classifyBatch(elements: ElementSnapshot[]): ElementClassification[] {
    return elements.map(el => this.classify(el));
  }

  private inferCategory(element: ElementSnapshot): ElementCategory {
    const tagName = element.tagName.toLowerCase();
    const role = element.ariaRole;
    const type = element.attributes['type'] || '';

    if (tagName === 'button') return 'button';
    if (tagName === 'a') return 'link';

    if (tagName === 'input') {
      if (type === 'file') return 'file';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      return 'input';
    }

    if (tagName === 'textarea') return 'textarea';
    if (tagName === 'select') return 'select';
    if (tagName === 'form') return 'form';
    if (tagName === 'nav') return 'nav';

    if (role === 'button') return 'button';
    if (role === 'link') return 'link';
    if (role === 'checkbox') return 'checkbox';
    if (role === 'radio') return 'radio';
    if (role === 'textbox' || role === 'searchbox') return 'input';
    if (role === 'combobox' || role === 'listbox') return 'select';
    if (role === 'dialog' || role === 'alertdialog') return 'dialog';

    if (['ul', 'ol', 'li'].includes(tagName)) return 'list';

    return 'other';
  }

  private inferRole(element: ElementSnapshot): string {
    const role = getAriaRole(element as unknown as Element);
    return role || element.ariaRole || element.tagName;
  }

  private isInteractiveElement(category: ElementCategory): boolean {
    return ['button', 'link', 'input', 'textarea', 'select', 'checkbox', 'radio', 'file'].includes(category);
  }

  private isActionable(category: ElementCategory): boolean {
    return ['button', 'link'].includes(category);
  }

  private extractLabels(element: ElementSnapshot): string[] {
    const labels: string[] = [];

    if (element.text) labels.push(element.text.trim());
    if (element.ariaLabel) labels.push(element.ariaLabel.trim());
    if (element.accessibleName) labels.push(element.accessibleName.trim());
    if (element.accessibleDescription) labels.push(element.accessibleDescription.trim());
    if (element.attributes['placeholder']) labels.push(element.attributes['placeholder']);
    if (element.attributes['title']) labels.push(element.attributes['title']);

    return Array.from(new Set(labels.filter(l => l.length > 0)));
  }

  private computeBaseConfidence(category: ElementCategory): number {
    switch (category) {
      case 'button': return 0.6;
      case 'link': return 0.6;
      case 'input': return 0.8;
      case 'textarea': return 0.8;
      case 'select': return 0.8;
      case 'file': return 0.8;
      case 'dialog': return 0.7;
      default: return 0.4;
    }
  }
}

export function classifyElement(element: ElementSnapshot): ElementClassification {
  return new ElementClassifier().classify(element);
}