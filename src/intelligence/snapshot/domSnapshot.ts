import type { ElementSnapshot } from '../models/Snapshot';
import {
  isVisible,
  getBoundingBox,
  getAttributes,
  getAccessibleName,
  getAccessibleDescription,
  getAriaRole,
  getAriaStates,
  isInteractive
} from '../utils/domUtils';
import { extractVisualMetrics } from '../utils/visualUtils';
import { logger } from '../utils/logging';
import { MAX_ELEMENTS_IN_SNAPSHOT } from '../utils/constants';

let elementIdCounter = 0;

function generateElementId(): string {
  return `el_${Date.now()}_${elementIdCounter++}`;
}

export interface DomSnapshotOptions {
  includeHidden?: boolean;
  maxElements?: number;
  includeComputedStyle?: boolean;
}

export interface DomSnapshotResult {
  elements: ElementSnapshot[];
  capturedCount: number;
  totalCount: number;
  truncated: boolean;
}

export function captureDomSnapshot(
  root: Element | Document = document,
  options: DomSnapshotOptions = {}
): DomSnapshotResult {
  const {
    includeHidden = false,
    maxElements = MAX_ELEMENTS_IN_SNAPSHOT,
    includeComputedStyle = true
  } = options;

  elementIdCounter = 0;

  const interactiveElements = collectInteractiveElements(root);
  const totalCount = interactiveElements.length;
  const elements: ElementSnapshot[] = [];
  const idMap = new Map<Element, string>();

  for (const el of interactiveElements) {
    if (elements.length >= maxElements) break;

    const visible = isVisible(el);
    if (!visible && !includeHidden) continue;

    const id = generateElementId();
    idMap.set(el, id);

    const rect = getBoundingBox(el);
    const attrs = getAttributes(el);
    const computedStyle = extractVisualMetrics(el);

    elements.push({
      id,
      tagName: el.tagName.toLowerCase(),
      text: el.textContent?.trim() || '',
      ariaLabel: el.getAttribute('aria-label') || '',
      ariaRole: getAriaRole(el),
      attributes: attrs,
      boundingBox: rect
        ? {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            left: rect.left
          }
        : null,
      visible,
      enabled: !el.hasAttribute('disabled'),
      focused: el === document.activeElement,
      parentId: null,
      childrenIds: [],
      computedStyle: includeComputedStyle
        ? {
            color: computedStyle.color,
            backgroundColor: computedStyle.backgroundColor,
            fontSize: computedStyle.fontSize,
            fontWeight: String(computedStyle.fontWeight),
            display: computedStyle.cursor === 'pointer' ? 'flex' : undefined,
            visibility: 'visible',
            opacity: computedStyle.opacity,
            position: '',
            zIndex: '',
            borderColor: computedStyle.border,
            borderWidth: computedStyle.border,
          }
        : undefined,
      inAccessibilityTree: isInteractive(el),
      accessibleName: getAccessibleName(el),
      accessibleDescription: getAccessibleDescription(el)
    });
  }

  for (const el of interactiveElements) {
    const id = idMap.get(el);
    if (!id) continue;

    const parentId = el.parentElement ? idMap.get(el.parentElement) : null;
    const elementSnapshot = elements.find(e => e.id === id);
    if (elementSnapshot) {
      elementSnapshot.parentId = parentId || null;
    }

    if (parentId) {
      const parentSnapshot = elements.find(e => e.id === parentId);
      if (parentSnapshot && !parentSnapshot.childrenIds.includes(id)) {
        parentSnapshot.childrenIds.push(id);
      }
    }
  }

  return {
    elements,
    capturedCount: elements.length,
    totalCount,
    truncated: totalCount > maxElements
  };
}

function collectInteractiveElements(root: Element | Document): Element[] {
  const selector = [
    'button',
    'a[href]',
    'input',
    'select',
    'textarea',
    'label',
    '[role]',
    '[tabindex]',
    '[contenteditable]',
    'dialog',
    'form',
    'option'
  ].join(', ');

  const container = root instanceof Document ? root.documentElement : root;
  const found = Array.from(container.querySelectorAll(selector));
  return found.filter(el => {
    return !el.closest('[aria-hidden="true"]');
  });
}

export function elementToSnapshot(el: Element): ElementSnapshot | null {
  if (!el) return null;

  const rect = getBoundingBox(el);
  const attrs = getAttributes(el);
  const visible = isVisible(el);

  const computedStyle = extractVisualMetrics(el);

  return {
    id: generateElementId(),
    tagName: el.tagName.toLowerCase(),
    text: el.textContent?.trim() || '',
    ariaLabel: el.getAttribute('aria-label') || '',
    ariaRole: getAriaRole(el),
    attributes: attrs,
    boundingBox: rect
      ? {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          left: rect.left
        }
      : null,
    visible,
    enabled: !el.hasAttribute('disabled'),
    focused: el === document.activeElement,
    parentId: el.parentElement ? el.parentElement.id : null,
    childrenIds: [],
    computedStyle: {
      color: computedStyle.color,
      backgroundColor: computedStyle.backgroundColor,
      fontSize: computedStyle.fontSize,
      fontWeight: String(computedStyle.fontWeight),
      display: computedStyle.cursor === 'pointer' ? 'flex' : undefined,
      visibility: 'visible',
      opacity: computedStyle.opacity,
      position: '',
      zIndex: '',
      borderColor: computedStyle.border,
      borderWidth: computedStyle.border,
    },
    inAccessibilityTree: isInteractive(el),
    accessibleName: getAccessibleName(el),
    accessibleDescription: getAccessibleDescription(el)
  };
}

export function queryElementsForSnapshot(
  root: Element | Document = document,
  predicate?: (el: Element) => boolean
): ElementSnapshot[] {
  const elements = collectInteractiveElements(root);
  const snapshots: ElementSnapshot[] = [];

  for (const el of elements) {
    if (predicate && !predicate(el)) continue;
    const snapshot = elementToSnapshot(el);
    if (snapshot) snapshots.push(snapshot);
  }

  logger.debug(`Captured ${snapshots.length} elements`);
  return snapshots;
}