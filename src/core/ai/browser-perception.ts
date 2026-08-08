import { isVisible } from '../dom-scanner';
import type { BrowserPerception, PerceptionField, PerceptionButton, PerceptionValidationError } from './ai-types';

export const elementMap = new Map<string, HTMLElement>();

let fieldCounter = 0;
let buttonCounter = 0;

function resetCounters() {
  fieldCounter = 0;
  buttonCounter = 0;
  elementMap.clear();
}

function getNextFieldId(el: HTMLElement): string {
  const id = `ai-field-${fieldCounter++}`;
  elementMap.set(id, el);
  return id;
}

function getNextButtonId(el: HTMLElement): string {
  const id = `ai-button-${buttonCounter++}`;
  elementMap.set(id, el);
  return id;
}

function escapeId(id: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
}

/**
 * Extracts raw label text associated with an element.
 */
function getLabelText(el: HTMLElement): string {
  const id = el.getAttribute('id');
  const forLabel = id ? document.querySelector(`label[for="${escapeId(id)}"]`) : null;
  
  let labelText = (
    el.closest('label')?.textContent ??
    forLabel?.textContent ??
    el.getAttribute('aria-label') ??
    el.getAttribute('placeholder') ??
    el.getAttribute('title') ??
    el.getAttribute('name') ??
    ''
  ).trim();

  // If inside fieldset, prepend legend text if available
  const fieldset = el.closest('fieldset');
  const legend = fieldset?.querySelector('legend');
  if (legend && legend.textContent) {
    const legendText = legend.textContent.trim();
    if (labelText && !legendText.includes(labelText)) {
      labelText = `${legendText} - ${labelText}`;
    } else {
      labelText = legendText;
    }
  }

  // Fallback: search for nearby previous sibling elements that might be label containers
  if (!labelText) {
    const prev = el.previousElementSibling;
    if (prev && (prev.tagName === 'SPAN' || prev.tagName === 'DIV' || prev.tagName === 'LABEL')) {
      labelText = (prev.textContent ?? '').trim();
    }
  }

  return labelText.replace(/\s+/g, ' ');
}

/**
 * Returns options for a select element, radio inputs, or custom dropdowns.
 */
function getOptionsForElement(el: HTMLElement): string[] {
  const options: string[] = [];

  if (el instanceof HTMLSelectElement) {
    return Array.from(el.options)
      .map(o => o.textContent?.trim() || '')
      .filter(Boolean);
  }

  // If custom dropdown / combobox
  const ariaOwns = el.getAttribute('aria-owns') || el.getAttribute('aria-controls');
  if (ariaOwns) {
    const listbox = document.getElementById(ariaOwns);
    if (listbox) {
      const opts = Array.from(listbox.querySelectorAll('[role="option"], option, li'));
      for (const opt of opts) {
        const text = opt.textContent?.trim();
        if (text) options.push(text);
      }
    }
  }

  const container = el.closest('[class*="select"], [class*="dropdown"], [class*="combobox"]');
  if (container) {
    const opts = Array.from(container.querySelectorAll('[role="option"], [class*="option"], li'));
    for (const opt of opts) {
      const text = opt.textContent?.trim();
      if (text) options.push(text);
    }
  }

  return Array.from(new Set(options)).filter(Boolean);
}

/**
 * Checks if a control is currently filled/checked/selected.
 */
function isFilled(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      return el.checked;
    }
    return !!el.value.trim();
  }
  if (el instanceof HTMLTextAreaElement) {
    return !!el.value.trim();
  }
  if (el instanceof HTMLSelectElement) {
    return el.selectedIndex >= 0 && el.value !== '';
  }
  // Custom roles
  const ariaChecked = el.getAttribute('aria-checked');
  if (ariaChecked === 'true') return true;
  if (ariaChecked === 'false') return false;

  const value = el.textContent?.trim() || '';
  return !!value;
}

/**
 * Detects the control type.
 */
function getControlType(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el instanceof HTMLSelectElement) {
    return el.multiple ? 'multiselect' : 'select';
  }
  if (el instanceof HTMLInputElement) {
    const t = el.type || 'text';
    if (t === 'checkbox') return 'checkbox';
    if (t === 'radio') return 'radio';
    if (t === 'file') return 'file';
    if (t === 'number') return 'number';
    if (t === 'date') return 'date';
    if (t === 'email') return 'email';
    if (t === 'tel') return 'tel';
    return t;
  }

  const role = el.getAttribute('role');
  if (role === 'combobox') return 'combobox';
  if (role === 'listbox') return 'listbox';
  if (role === 'checkbox') return 'checkbox';
  if (role === 'radio') return 'radio';

  return 'custom';
}

/**
 * Captures browser perception representation of the page.
 */
export function captureBrowserPerception(scope: Element | Document): BrowserPerception {
  resetCounters();

  const url = window.location.href;
  const hostname = window.location.hostname;
  const title = window.document.title;

  // 1. Detect dialog/modal
  let dialogVisible = false;
  let dialogTitle = '';
  let dialogText = '';

  const dialogEl = document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]');
  if (dialogEl && isVisible(dialogEl)) {
    dialogVisible = true;
    const header = dialogEl.querySelector('h1, h2, h3, [class*="header"], [class*="title"]');
    dialogTitle = (header?.textContent ?? 'Modal Dialog').trim();
    dialogText = (dialogEl.textContent ?? '').replace(/\s+/g, ' ').slice(0, 300).trim();
  }

  // 2. Scan visible fields (inputs, textareas, selects, and custom comboboxes)
  const fields: PerceptionField[] = [];
  const processedRadios = new Set<string>();

  // Find all potential interactive elements
  const controls = Array.from(scope.querySelectorAll('input, select, textarea, [role="combobox"], [role="listbox"], [role="checkbox"], [role="radio"]')) as HTMLElement[];

  for (const el of controls) {
    if (!isVisible(el)) continue;

    // Filter out common helper buttons or buttons disguised as elements
    if (el instanceof HTMLInputElement && ['submit', 'button', 'reset', 'image', 'hidden'].includes(el.type)) {
      continue;
    }

    const typeAttr = el instanceof HTMLInputElement ? el.type : undefined;
    const controlType = getControlType(el);

    // Group radio buttons by name to keep JSON compact
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      const name = el.getAttribute('name');
      if (name) {
        if (processedRadios.has(name)) continue;
        processedRadios.add(name);

        // Gather options and labels for this radio group
        const radioGroupId = getNextFieldId(el);
        const parentScope = el.closest('form') || el.closest('div[role="dialog"]') || scope;
        const groupElements = Array.from(parentScope.querySelectorAll(`input[type="radio"][name="${name}"]`)) as HTMLInputElement[];
        
        const options: string[] = [];
        let groupFilled = false;
        let isGroupRequired = false;

        for (const item of groupElements) {
          if (item.checked) groupFilled = true;
          if (item.hasAttribute('required')) isGroupRequired = true;

          const labelId = item.getAttribute('id');
          const forLabel = labelId ? parentScope.querySelector(`label[for="${escapeId(labelId)}"]`) : null;
          const text = (
            forLabel?.textContent ??
            item.closest('label')?.textContent ??
            item.getAttribute('value') ??
            ''
          ).trim();
          if (text) options.push(text);
        }

        const labelText = getLabelText(el);
        fields.push({
          id: radioGroupId,
          label: labelText || `Select ${name}`,
          controlType: 'radio',
          type: 'radio',
          required: isGroupRequired || el.hasAttribute('required'),
          disabled: el.disabled,
          filled: groupFilled,
          options,
        });
        continue;
      }
    }

    // Regular field
    const id = getNextFieldId(el);
    const labelText = getLabelText(el);
    const required =
      el.hasAttribute('required') ||
      el.getAttribute('aria-required') === 'true' ||
      /\*/.test(labelText) ||
      /required/i.test(labelText);

    fields.push({
      id,
      label: labelText || `Unlabeled ${el.tagName.toLowerCase()}`,
      controlType,
      type: typeAttr,
      placeholder: el.getAttribute('placeholder') ?? undefined,
      ariaLabel: el.getAttribute('aria-label') ?? undefined,
      required,
      disabled: (el as any).disabled ?? el.getAttribute('aria-disabled') === 'true',
      filled: isFilled(el),
      options: controlType === 'select' || controlType === 'combobox' ? getOptionsForElement(el) : undefined,
    });
  }

  // 3. Scan visible buttons
  const buttons: PerceptionButton[] = [];
  const buttonEls = Array.from(scope.querySelectorAll('button, input[type="button"], input[type="submit"], a[role="button"], [role="button"]')) as HTMLElement[];

  for (const el of buttonEls) {
    if (!isVisible(el)) continue;

    const id = getNextButtonId(el);
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
    const typeAttr = el instanceof HTMLButtonElement || el instanceof HTMLInputElement ? el.type : undefined;

    buttons.push({
      id,
      text: text || el.getAttribute('aria-label') || 'Button',
      ariaLabel: el.getAttribute('aria-label') ?? undefined,
      type: typeAttr,
      disabled: (el as any).disabled ?? el.getAttribute('aria-disabled') === 'true',
    });
  }

  // 4. Scan visible validation errors
  const validationErrors: PerceptionValidationError[] = [];
  
  // Find visible error messages using roles and common indicator elements
  const errorElements = Array.from(scope.querySelectorAll('[role="alert"], [class*="error"], [class*="feedback--error"], [id*="error"]')) as HTMLElement[];
  const seenErrors = new Set<string>();

  for (const el of errorElements) {
    if (!isVisible(el)) continue;
    
    // Ignore interactive element styles themselves, fetch only text nodes
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
    if (text && text.length > 3 && text.length < 200 && !seenErrors.has(text)) {
      // Basic check if the text contents seem to contain common validation terms
      const textLower = text.toLowerCase();
      if (
        textLower.includes('required') ||
        textLower.includes('error') ||
        textLower.includes('invalid') ||
        textLower.includes('select') ||
        textLower.includes('enter') ||
        textLower.includes('please')
      ) {
        seenErrors.add(text);
        validationErrors.push({ text });
      }
    }
  }

  return {
    page: { url, hostname, title },
    dialog: { visible: dialogVisible, title: dialogTitle, text: dialogText || undefined },
    fields,
    buttons,
    validationErrors,
  };
}

/**
 * Calculates a lightweight signature string based on the perception structure.
 */
export function getPageSignature(perception: BrowserPerception): string {
  const url = perception.page.url;
  const dialogTitle = perception.dialog.visible ? perception.dialog.title : '';
  const fieldsSig = perception.fields
    .map(f => `${f.label}:${f.controlType}:${f.required}:${f.filled}`)
    .sort()
    .join('|');
  const buttonsSig = perception.buttons
    .map(b => `${b.text}:${b.disabled}`)
    .sort()
    .join('|');
  const errorsSig = perception.validationErrors
    .map(e => e.text)
    .sort()
    .join('|');

  return `${url}#${dialogTitle}#${fieldsSig}#${buttonsSig}#${errorsSig}`;
}
