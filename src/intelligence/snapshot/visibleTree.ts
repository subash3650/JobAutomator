import type { ElementSnapshot } from '../models/Snapshot';
import { isVisible, isInViewport } from '../utils/domUtils';

export interface VisibleTreeResult {
  visibleElements: ElementSnapshot[];
  hiddenElements: ElementSnapshot[];
  viewportElements: ElementSnapshot[];
}

export function analyzeVisibleTree(elements: ElementSnapshot[]): VisibleTreeResult {
  const visibleElements: ElementSnapshot[] = [];
  const hiddenElements: ElementSnapshot[] = [];
  const viewportElements: ElementSnapshot[] = [];

  for (const element of elements) {
    const visible = element.visible;
    if (visible) {
      visibleElements.push(element);
    } else {
      hiddenElements.push(element);
    }

    const box = element.boundingBox;
    if (visible && box) {
      const isInView = isRectInViewport(box);
      if (isInView) viewportElements.push(element);
    }
  }

  return {
    visibleElements,
    hiddenElements,
    viewportElements
  };
}

function isRectInViewport(box: { x: number; y: number; width: number; height: number }): boolean {
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

  return (
    box.x + box.width > 0 &&
    box.y + box.height > 0 &&
    box.x < viewportWidth &&
    box.y < viewportHeight
  );
}

export function getTopLevelElements(elements: ElementSnapshot[]): ElementSnapshot[] {
  const ids = new Set(elements.map(e => e.id));
  return elements.filter(e => e.parentId === null || !ids.has(e.parentId));
}

export function countVisibleElements(elements: ElementSnapshot[]): number {
  return elements.filter(e => e.visible).length;
}

export function findVisibleByText(
  elements: ElementSnapshot[],
  text: string,
  caseSensitive = false
): ElementSnapshot[] {
  const needle = caseSensitive ? text : text.toLowerCase();
  return elements.filter(e => {
    if (!e.visible) return false;
    const elementText = caseSensitive ? e.text : e.text.toLowerCase();
    return elementText.includes(needle);
  });
}

export function findVisibleByAriaLabel(
  elements: ElementSnapshot[],
  label: string,
  caseSensitive = false
): ElementSnapshot[] {
  const needle = caseSensitive ? label : label.toLowerCase();
  return elements.filter(e => {
    if (!e.visible) return false;
    const aria = caseSensitive ? e.ariaLabel : e.ariaLabel.toLowerCase();
    return aria === needle;
  });
}