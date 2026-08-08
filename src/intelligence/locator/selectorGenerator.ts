import type { ElementSnapshot } from '../models/Snapshot';

export interface GeneratedSelector {
  selector: string;
  specificity: number;
  reliability: number;
  category: 'id' | 'data-test' | 'aria' | 'class' | 'structure' | 'text' | 'position';
}

export class SelectorGenerator {
  generateForElement(element: ElementSnapshot): GeneratedSelector[] {
    const selectors: GeneratedSelector[] = [];

    this.addIdSelector(element, selectors);
    this.addDataTestSelector(element, selectors);
    this.addAriaSelector(element, selectors);
    this.addRoleSelector(element, selectors);
    this.addClassSelector(element, selectors);
    this.addTextSelector(element, selectors);

    return selectors.sort((a, b) => b.reliability - a.reliability);
  }

  getBestSelector(element: ElementSnapshot): string {
    const selectors = this.generateForElement(element);
    return selectors[0]?.selector || '';
  }

  private addIdSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const id = element.attributes['id'];
    if (id) {
      selectors.push({
        selector: `#${this.escapeSelector(id)}`,
        specificity: 100,
        reliability: 1,
        category: 'id'
      });
    }
  }

  private addDataTestSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const testId = element.attributes['data-test-id'] || element.attributes['data-testid'] || element.attributes['data-qa'];
    if (testId) {
      const attrName = element.attributes['data-test-id']
        ? 'data-test-id'
        : element.attributes['data-testid']
          ? 'data-testid'
          : 'data-qa';
      selectors.push({
        selector: `[${attrName}="${this.escapeSelector(testId)}"]`,
        specificity: 10,
        reliability: 0.95,
        category: 'data-test'
      });
    }
  }

  private addAriaSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const ariaLabel = element.ariaLabel || element.accessibleName;
    if (ariaLabel) {
      selectors.push({
        selector: `[aria-label="${this.escapeSelector(ariaLabel)}"]`,
        specificity: 10,
        reliability: 0.9,
        category: 'aria'
      });
    }
  }

  private addRoleSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const role = element.ariaRole;
    const tagName = element.tagName;

    if (role === 'button' && tagName === 'button') {
      selectors.push({
        selector: 'button',
        specificity: 1,
        reliability: 0.4,
        category: 'class'
      });
    } else if (tagName) {
      selectors.push({
        selector: tagName,
        specificity: 1,
        reliability: 0.3,
        category: 'class'
      });
    }
  }

  private addClassSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const classes = (element.attributes['class'] || '').split(/\s+/).filter(Boolean);

    if (classes.length > 0) {
      const unique = classes.filter(c => !c.includes('button') || classes.length === 1);
      const classSelector = unique.map(c => `.${this.escapeSelector(c)}`).join('');
      selectors.push({
        selector: `${element.tagName}${classSelector}`,
        specificity: 10,
        reliability: 0.6,
        category: 'class'
      });
    }
  }

  private addTextSelector(element: ElementSnapshot, selectors: GeneratedSelector[]): void {
    const text = element.text?.trim();
    if (text && text.length <= 50) {
      const escaped = this.escapeSelector(text.replace(/["\\]/g, ''));
      selectors.push({
        selector: `${element.tagName}:has-text("${escaped}")`,
        specificity: 0,
        reliability: 0.5,
        category: 'text'
      });
    }
  }

  private escapeSelector(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/:/g, '\\:').replace(/\./g, '\\.');
  }
}

export function generateSelectors(element: ElementSnapshot): GeneratedSelector[] {
  return new SelectorGenerator().generateForElement(element);
}

export function getBestSelector(element: ElementSnapshot): string {
  return new SelectorGenerator().getBestSelector(element);
}