export interface ReplayRecord {
  id: string;
  sessionId: string;
  platform: string;
  goal: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  success: boolean;
  snapshots: ReplaySnapshot[];
  actions: ReplayAction[];
  finalState: PageState;
  error?: string;
  metadata: ReplayMetadata;
}

export interface ReplaySnapshot {
  id: string;
  timestamp: number;
  url: string;
  title: string;
  visibleText: string;
  pageState: PageState;
  elements: ReplayElement[];
  metadata: PageMetadata;
}

export interface ReplayElement {
  id: string;
  tagName: string;
  text: string;
  ariaLabel: string;
  ariaRole: string;
  attributes: Record<string, string>;
  boundingBox: BoundingBox | null;
  visible: boolean;
  enabled: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ReplayAction {
  id: string;
  timestamp: number;
  intent: string;
  action: 'click' | 'fill' | 'select' | 'upload' | 'verify' | 'wait' | 'navigate';
  targetElementId: string | null;
  targetSelector: string | null;
  params: Record<string, unknown>;
  result: 'success' | 'failure' | 'partial';
  durationMs: number;
  error?: string;
  snapshotBeforeId: string;
  snapshotAfterId: string | null;
  stateBefore: PageState;
  stateAfter: PageState | null;
}

export interface ReplayMetadata {
  userAgent: string;
  viewport: ViewportInfo;
  platform: string;
  goal: string;
  totalActions: number;
  successfulActions: number;
  failedActions: number;
  recoveryActions: number;
}

export interface ViewportInfo {
  width: number;
  height: number;
  devicePixelRatio: number;
}

export interface ReplayOptions {
  speed?: number;
  pauseOnFailure?: boolean;
  maxSteps?: number;
  filterIntents?: string[];
}

export interface ReplayResult {
  success: boolean;
  completedSteps: number;
  failedStep: ReplayAction | null;
  error?: string;
  durationMs: number;
  screenshots?: string[];
}

import { PageState } from './State';
import type { PageMetadata } from './Snapshot';