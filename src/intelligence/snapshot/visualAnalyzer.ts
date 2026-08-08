import type { ElementSnapshot, BoundingBox, ViewportInfo } from '../models/Snapshot';
import { extractVisualMetrics } from '../utils/visualUtils';
import { logger } from '../utils/logging';

export interface VisualAnalysisResult {
  primaryColor: string;
  secondaryColor: string;
  hasBlueButton: boolean;
  hasGreenButton: boolean;
  hasRedButton: boolean;
  dominantColors: string[];
  elementsByColor: Map<string, number>;
}

export interface VisualElementInfo {
  elementId: string;
  visualWeight: number;
  isPrimary: boolean;
  isRounded: boolean;
  hasIcon: boolean;
  contrast: number;
  color: string;
  backgroundColor: string;
  area: number;
}

export function analyzeVisualPatterns(elements: ElementSnapshot[]): VisualAnalysisResult {
  const colorCounts = new Map<string, number>();
  let hasBlueButton = false;
  let hasGreenButton = false;
  let hasRedButton = false;

  for (const el of elements) {
    if (el.computedStyle?.backgroundColor) {
      const color = el.computedStyle.backgroundColor;
      colorCounts.set(color, (colorCounts.get(color) || 0) + 1);

      const normalized = normalizeColor(color);
      if (isBlueish(normalized)) hasBlueButton = true;
      if (isGreenish(normalized)) hasGreenButton = true;
      if (isReddish(normalized)) hasRedButton = true;
    }
  }

  const sortedColors = [...colorCounts.entries()].sort((a, b) => b[1] - a[1]);
  const dominantColors = sortedColors.slice(0, 5).map(([color]) => color);

  return {
    primaryColor: dominantColors[0] || '',
    secondaryColor: dominantColors[1] || '',
    hasBlueButton,
    hasGreenButton,
    hasRedButton,
    dominantColors,
    elementsByColor: colorCounts
  };
}

export function computeVisualWeight(element: ElementSnapshot): VisualElementInfo {
  const box = element.boundingBox;
  const area = box ? box.width * box.height : 0;
  const bgColor = element.computedStyle?.backgroundColor || '';
  const textColor = element.computedStyle?.color || '';
  const hasIcon = element.text.trim().length === 0 && area > 0;

  const visualWeight =
    (element.computedStyle?.fontWeight === '600' || element.computedStyle?.fontWeight === '700' ? 2 : 0) +
    (element.computedStyle?.backgroundColor && element.computedStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' ? 1.5 : 0) +
    (element.computedStyle?.borderColor && element.computedStyle.borderColor !== 'rgba(0, 0, 0, 0)' ? 1 : 0) +
    (element.computedStyle?.opacity === '1' ? 1 : 0);

  const isPrimary =
    element.ariaRole === 'button' &&
    bgColor !== 'rgba(0, 0, 0, 0)' &&
    (normalizeColor(bgColor).toLowerCase() !== normalizeColor(textColor).toLowerCase());

  return {
    elementId: element.id,
    visualWeight,
    isPrimary,
    isRounded: element.computedStyle?.borderColor ? true : false,
    hasIcon,
    contrast: 1,
    color: textColor,
    backgroundColor: bgColor,
    area
  };
}

export function analyzeElementVisuals(el: ElementSnapshot): VisualElementInfo {
  return computeVisualWeight(el);
}

export function getDominantColor(elements: ElementSnapshot[]): string {
  const analysis = analyzeVisualPatterns(elements);
  return analysis.primaryColor;
}

function normalizeColor(color: string): string {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (match) {
    const [r, g, b] = [match[1], match[2], match[3]].map(Number);
    return `rgb(${r},${g},${b})`;
  }
  return color.toLowerCase();
}

function isBlueish(color: string): boolean {
  const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (!match) return false;
  const b = Number(match[3]);
  const r = Number(match[1]);
  return b > r && b > 150;
}

function isGreenish(color: string): boolean {
  const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (!match) return false;
  const g = Number(match[2]);
  const r = Number(match[1]);
  const b = Number(match[3]);
  return g > r && g > b && g > 100;
}

function isReddish(color: string): boolean {
  const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  return r > g && r > b && r > 150;
}

export function captureViewportInfo(): ViewportInfo {
  return {
    width: window.innerWidth || document.documentElement.clientWidth,
    height: window.innerHeight || document.documentElement.clientHeight,
    scrollX: window.scrollX || window.pageXOffset || 0,
    scrollY: window.scrollY || window.pageYOffset || 0,
    devicePixelRatio: window.devicePixelRatio || 1
  };
}

export function boxToBoundingBox(rect: DOMRect): BoundingBox {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left
  };
}