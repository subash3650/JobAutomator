export interface VisualMetrics {
  color: string;
  backgroundColor: string;
  fontSize: string;
  fontWeight: string | number;
  fontStyle: string;
  textDecoration: string;
  border: string;
  borderRadius: string;
  boxShadow: string;
  cursor: string;
  opacity: string;
  width: number;
  height: number;
  area: number;
  aspectRatio: number;
}

export function extractVisualMetrics(element: Element): VisualMetrics {
  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  return {
    color: style.color || '',
    backgroundColor: style.backgroundColor || 'rgba(0, 0, 0, 0)',
    fontSize: style.fontSize || '',
    fontWeight: style.fontWeight || '',
    fontStyle: style.fontStyle || '',
    textDecoration: style.textDecoration || '',
    border: style.border || '',
    borderRadius: style.borderRadius || '',
    boxShadow: style.boxShadow || '',
    cursor: style.cursor || '',
    opacity: style.opacity || '1',
    width: rect.width || 0,
    height: rect.height || 0,
    area: (rect.width || 0) * (rect.height || 0),
    aspectRatio: rect.height ? rect.width / rect.height : 0
  };
}

export function isPrimaryButton(metrics: VisualMetrics, siblingMetrics: VisualMetrics[]): boolean {
  const primaryHints = [
    metrics.cursor === 'pointer' && metrics.backgroundColor !== 'rgba(0, 0, 0, 0)',
    metrics.boxShadow !== 'none' && metrics.boxShadow !== '',
    isHighContrast(metrics),
    isLargerThanSiblings(metrics, siblingMetrics),
    metrics.borderRadius !== '' && Number(metrics.fontWeight) >= 600
  ];

  const primaryScore = primaryHints.filter(Boolean).length;
  return primaryScore >= 2;
}

export function isHighContrast(metrics: VisualMetrics): boolean {
  const color = metrics.color;
  const bg = metrics.backgroundColor;

  if (color === 'rgba(0, 0, 0, 0)' || bg === 'rgba(0, 0, 0, 0)') return false;

  const textRgb = parseColor(color);
  const bgRgb = parseColor(bg);

  if (!textRgb || !bgRgb) return false;

  const textLuminance = getLuminance(textRgb.r, textRgb.g, textRgb.b);
  const bgLuminance = getLuminance(bgRgb.r, bgRgb.g, bgRgb.b);

  const contrast = (Math.max(textLuminance, bgLuminance) + 0.05) / (Math.min(textLuminance, bgLuminance) + 0.05);
  return contrast >= 3;
}

function parseColor(color: string): { r: number; g: number; b: number } | null {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (match && match[1] && match[2] && match[3]) {
    return { r: parseInt(match[1], 10), g: parseInt(match[2], 10), b: parseInt(match[3], 10) };
  }

  const hexMatch = color.match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (hexMatch && hexMatch[1]) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16)
    };
  }

  return null;
}

function getLuminance(r: number, g: number, b: number): number {
  const values = [r, g, b].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (values[0] ?? 0) + 0.7152 * (values[1] ?? 0) + 0.0722 * (values[2] ?? 0);
}

export function isLargerThanSiblings(metrics: VisualMetrics, siblings: VisualMetrics[]): boolean {
  if (siblings.length === 0) return true;
  const avgArea = siblings.reduce((sum, m) => sum + m.area, 0) / siblings.length;
  return metrics.area > avgArea * 1.2;
}

export function isRounded(metrics: VisualMetrics): boolean {
  return metrics.borderRadius !== '0px' && metrics.borderRadius !== '';
}

export function getContrastRatio(color1: string, color2: string): number {
  const rgb1 = parseColor(color1);
  const rgb2 = parseColor(color2);

  if (!rgb1 || !rgb2) return 1;

  const l1 = getLuminance(rgb1.r, rgb1.g, rgb1.b);
  const l2 = getLuminance(rgb2.r, rgb2.g, rgb2.b);

  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function getTextColorMetrics(metrics: VisualMetrics): { color: string; contrast: number } {
  return {
    color: metrics.color,
    contrast: getContrastRatio(metrics.color, metrics.backgroundColor)
  };
}

export function hasIcon(element: Element): boolean {
  return (
    element.querySelector('svg, i[class*="icon"], span[class*="icon"], [class*="material-icons"]') !== null ||
    element.hasAttribute('data-icon') ||
    (element.querySelector('[class*="icon"]') !== null)
  );
}

export function hasRoundedCorners(element: Element): boolean {
  const metrics = extractVisualMetrics(element);
  return isRounded(metrics);
}

export function hasHoverEffect(element: Element): boolean {
  const style = window.getComputedStyle(element);
  return (
    style.cursor === 'pointer' &&
    (style.transition !== '' || style.animation !== 'none')
  );
}

export function computeElementSalience(element: Element, siblingMetrics: VisualMetrics[]): number {
  const metrics = extractVisualMetrics(element);
  let salience = 0;

  if (hasIcon(element)) salience += 1;
  if (isPrimaryButton(metrics, siblingMetrics)) salience += 2;
  if (isHighContrast(metrics)) salience += 1;
  if (hasHoverEffect(element)) salience += 1;
  if (metrics.area > 0) salience += Math.min(metrics.area / 10000, 1);

  return salience;
}

export function isVisuallyDistinct(element: Element, siblings: Element[]): boolean {
  const elementMetrics = extractVisualMetrics(element);
  const siblingMetrics = siblings.map(s => extractVisualMetrics(s));

  let distinctSignals = 0;
  for (const sm of siblingMetrics) {
    if (sm.backgroundColor !== elementMetrics.backgroundColor) distinctSignals++;
    if (sm.color !== elementMetrics.color) distinctSignals++;
    if (sm.fontSize !== elementMetrics.fontSize) distinctSignals++;
    if (sm.borderRadius !== elementMetrics.borderRadius) distinctSignals++;
  }

  return distinctSignals >= siblings.length;
}

export function inferElementKind(element: Element): string {
  const tagName = element.tagName.toLowerCase();
  const role = element.getAttribute('role');
  const type = element instanceof HTMLInputElement ? element.type : '';
  const text = element.textContent?.trim() || '';

  if (role) {
    const roleMap: Record<string, string> = {
      'button': 'button',
      'link': 'link',
      'textbox': 'input',
      'combobox': 'select',
      'listbox': 'select',
      'checkbox': 'checkbox',
      'radio': 'radio',
      'switch': 'switch',
      'slider': 'slider',
      'tab': 'tab',
      'dialog': 'dialog',
      'form': 'form',
    };
    if (roleMap[role]) return roleMap[role];
  }

  switch (tagName) {
    case 'button': return 'button';
    case 'a': return text ? 'link' : 'icon-button';
    case 'input':
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'file') return 'file';
      return 'input';
    case 'select': return 'select';
    case 'textarea': return 'textarea';
    case 'form': return 'form';
    case 'dialog': return 'dialog';
    default:
      if (element.getAttribute('contenteditable') === 'true') return 'textarea';
      if (element.querySelector('input, select, textarea')) return 'form';
      return tagName;
  }
}

export function getPrimaryColorMetrics(element: Element): { color: string; bgColor: string } {
  const metrics = extractVisualMetrics(element);
  return { color: metrics.color, bgColor: metrics.backgroundColor };
}

export function normalizeColor(color: string): string {
  const parsed = parseColor(color);
  if (!parsed) return color.toLowerCase();
  return `#${[parsed.r, parsed.g, parsed.b].map(c => c.toString(16).padStart(2, '0')).join('')}`;
}