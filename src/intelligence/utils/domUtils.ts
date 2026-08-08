export function isVisible(element: Element): boolean {
  if (!(element instanceof HTMLElement)) return true;
  
  const style = window.getComputedStyle(element);
  if (style.display === 'none') return false;
  if (style.visibility === 'hidden') return false;
  if (style.opacity === '0') return false;
  
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  
  // Check if element is in viewport (or close to it)
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  
  // Element is considered visible if it has any area
  return rect.width > 0 && rect.height > 0;
}

export function isInViewport(element: Element, threshold = 0): boolean {
  const rect = element.getBoundingClientRect();
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  
  return (
    rect.bottom >= threshold &&
    rect.right >= threshold &&
    rect.top <= viewportHeight - threshold &&
    rect.left <= viewportWidth - threshold
  );
}

export function isAboveFold(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  return rect.top < window.innerHeight && rect.bottom > 0;
}

export function getBoundingBox(element: Element): DOMRect | null {
  try {
    return element.getBoundingClientRect();
  } catch {
    return null;
  }
}

export function getComputedStyleSafe(element: Element, property: string): string {
  try {
    return window.getComputedStyle(element).getPropertyValue(property);
  } catch {
    return '';
  }
}

export function getComputedStyleObject(element: Element): CSSStyleDeclaration | null {
  try {
    return window.getComputedStyle(element);
  } catch {
    return null;
  }
}

export function getAttributes(element: Element): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const attr of element.attributes) {
    attrs[attr.name] = attr.value;
  }
  return attrs;
}

export function getAccessibleName(element: Element): string {
  // 1. aria-labelledby
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelEl = document.getElementById(labelledBy);
    if (labelEl) return labelEl.textContent?.trim() || '';
  }

  // 2. aria-label
  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();

  // 3. Native label element
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
    const id = element.id;
    if (id) {
      const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label) return label.textContent?.trim() || '';
    }
    const parentLabel = element.closest('label');
    if (parentLabel) return parentLabel.textContent?.trim() || '';
  }

  // 4. Title attribute
  const title = element.getAttribute('title');
  if (title) return title.trim();

  // 5. Placeholder
  const placeholder = element.getAttribute('placeholder');
  if (placeholder) return placeholder.trim();

  // 6. Text content (for buttons, links)
  const text = element.textContent?.trim();
  if (text) return text;

  return '';
}

export function getAccessibleDescription(element: Element): string {
  const describedBy = element.getAttribute('aria-describedby');
  if (describedBy) {
    const descEl = document.getElementById(describedBy);
    if (descEl) return descEl.textContent?.trim() || '';
  }
  return '';
}

export function getAriaRole(element: Element): string {
  const role = element.getAttribute('role');
  if (role) return role;

  // Implicit roles
  const tagName = element.tagName.toLowerCase();
  const type = element instanceof HTMLInputElement ? element.type : '';
  
  const implicitRoles: Record<string, string> = {
    'button': 'button',
    'a': 'link',
    'input': type === 'checkbox' ? 'checkbox' : type === 'radio' ? 'radio' : 'textbox',
    'textarea': 'textbox',
    'select': 'combobox',
    'form': 'form',
    'img': 'img',
    'nav': 'navigation',
    'main': 'main',
    'header': 'banner',
    'footer': 'contentinfo',
    'aside': 'complementary',
    'section': 'region',
    'article': 'article',
    'dialog': 'dialog',
    'ul': 'list',
    'ol': 'list',
    'li': 'listitem',
    'h1': 'heading',
    'h2': 'heading',
    'h3': 'heading',
    'h4': 'heading',
    'h5': 'heading',
    'h6': 'heading',
  };

  return implicitRoles[tagName] || (tagName === 'input' ? (type || 'textbox') : '');
}

export function getAriaStates(element: Element): Record<string, string> {
  const states: Record<string, string> = {};
  const attrs = element.attributes;
  
  for (const attr of attrs) {
    if (attr.name.startsWith('aria-') && attr.name !== 'aria-label' && attr.name !== 'aria-labelledby' && attr.name !== 'aria-describedby') {
      states[attr.name] = attr.value;
    }
  }
  
  // Common state attributes
  if (element.hasAttribute('disabled')) states['aria-disabled'] = 'true';
  if (element.hasAttribute('required')) states['aria-required'] = 'true';
  if (element.hasAttribute('readonly')) states['aria-readonly'] = 'true';
  if (element.hasAttribute('hidden')) states['aria-hidden'] = 'true';
  if (element instanceof HTMLInputElement) {
    if (element.checked !== undefined) states['aria-checked'] = element.checked.toString();
    if (element.type === 'checkbox' && element.indeterminate) states['aria-checked'] = 'mixed';
  }
  if (element instanceof HTMLDetailsElement) {
    states['aria-expanded'] = element.open.toString();
  }
  
  return states;
}

export function findFocusableElements(container: Element | Document = document): HTMLElement[] {
  const focusableSelectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
    '[contenteditable="true"]',
    '[role="button"]:not([aria-disabled="true"])',
    '[role="link"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="tab"]',
    '[role="checkbox"]:not([aria-disabled="true"])',
    '[role="radio"]:not([aria-disabled="true"])',
    '[role="switch"]:not([aria-disabled="true"])',
    '[role="slider"]:not([aria-disabled="true"])',
    '[role="spinbutton"]:not([aria-disabled="true"])',
    '[role="textbox"]:not([aria-readonly="true"])',
    '[role="combobox"]:not([aria-disabled="true"])',
    '[role="listbox"]:not([aria-disabled="true"])',
  ];

  const elements = container.querySelectorAll(focusableSelectors.join(', '));
  return Array.from(elements).filter(el => isVisible(el)) as HTMLElement[];
}

export function getElementPath(element: Element): string[] {
  const path: string[] = [];
  let current: Element | null = element;
  
  while (current && current !== document.body) {
    let selector = current.tagName.toLowerCase();
    
    if (current.id) {
      selector += `#${CSS.escape(current.id)}`;
    } else if (current.className && typeof current.className === 'string') {
      const classes = current.className.trim().split(/\s+/).filter(c => c.length > 0);
      if (classes.length > 0) {
        selector += `.${classes.map(c => CSS.escape(c)).join('.')}`;
      }
    }
    
    path.unshift(selector);
    current = current.parentElement;
  }
  
  return path;
}

export function generateSelector(element: Element): string {
  // Try ID first
  if (element.id) {
    return `#${CSS.escape(element.id)}`;
  }

  // Try data-test-id
  const testId = element.getAttribute('data-test-id') || element.getAttribute('data-testid');
  if (testId) {
    return `[data-test-id="${CSS.escape(testId)}"], [data-testid="${CSS.escape(testId)}"]`;
  }

  // Try aria-label
  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel) {
    return `[aria-label="${CSS.escape(ariaLabel)}"]`;
  }

  // Build from path
  const path = getElementPath(element);
  return path.join(' > ');
}

export function querySelectorAllSafe(selector: string, container: Element | Document = document): Element[] {
  try {
    return Array.from(container.querySelectorAll(selector));
  } catch {
    return [];
  }
}

export function querySelectorSafe(selector: string, container: Element | Document = document): Element | null {
  try {
    return container.querySelector(selector);
  } catch {
    return null;
  }
}

export function waitForElement(
  selector: string,
  timeoutMs: number = 5000,
  container: Element | Document = document
): Promise<Element | null> {
  return new Promise((resolve) => {
    const element = querySelectorSafe(selector, container);
    if (element) {
      resolve(element);
      return;
    }

    const observer = new MutationObserver(() => {
      const element = querySelectorSafe(selector, container);
      if (element) {
        observer.disconnect();
        resolve(element);
      }
    });

    observer.observe(container, { childList: true, subtree: true });

    setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeoutMs);
  });
}

export function scrollIntoViewIfNeeded(element: Element, options: ScrollIntoViewOptions = { block: 'center', behavior: 'auto' }): void {
  if (!isInViewport(element)) {
    element.scrollIntoView(options);
  }
}

export function isInteractive(element: Element): boolean {
  const interactiveTags = ['button', 'a', 'input', 'select', 'textarea', 'label'];
  const interactiveRoles = ['button', 'link', 'checkbox', 'radio', 'switch', 'slider', 'tab', 'menuitem', 'option', 'textbox', 'combobox', 'listbox', 'spinbutton'];
  
  const tagName = element.tagName.toLowerCase();
  const role = element.getAttribute('role');
  
  if (interactiveTags.includes(tagName)) return true;
  if (role && interactiveRoles.includes(role)) return true;
  if (element.hasAttribute('tabindex')) return true;
  if (element.hasAttribute('contenteditable')) return true;
  
  return false;
}

export function getFormFields(form: HTMLFormElement | Element): Element[] {
  const fieldSelectors = 'input, select, textarea, [contenteditable="true"]';
  return Array.from(form.querySelectorAll(fieldSelectors)).filter(el => isVisible(el));
}

export function getLabelForInput(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string | null {
  // aria-labelledby
  const labelledBy = input.getAttribute('aria-labelledby');
  if (labelledBy) {
    const label = document.getElementById(labelledBy);
    if (label) return label.textContent?.trim() || null;
  }

  // aria-label
  const ariaLabel = input.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();

  // Native label
  if (input.id) {
    const label = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    if (label) return label.textContent?.trim() || null;
  }

  // Parent label
  const parentLabel = input.closest('label');
  if (parentLabel) return parentLabel.textContent?.trim() || null;

  // Placeholder
  const placeholder = input.getAttribute('placeholder');
  if (placeholder) return placeholder.trim();

  // Title
  const title = input.getAttribute('title');
  if (title) return title.trim();

  return null;
}

export function escapeSelector(selector: string): string {
  return CSS.escape(selector);
}