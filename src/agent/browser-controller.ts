import type { BrowserState } from '@/src/shared/types';
import type { AgentWindowInfo, WindowDriver } from './types';
import { verifyLinkedInSession, isLinkedInUrl, isLinkedInSearchOrJobPage } from './session-guard';

export interface BrowserControllerDeps {
  driver: WindowDriver;
  getState(): BrowserState | null;
  saveState(patch: Partial<BrowserState>): Promise<void>;
  sendToTab?(tabId: number, msg: unknown): Promise<unknown>;
  humanDelayMs?: number;
  searchTransitionDelayMs?: number;
}

export interface ScrollObservation {
  deltaCollected: number;
  consecutiveEmptyScrolls: number;
  stableThreshold: number;
}

export function isScrollStable(observation: ScrollObservation): boolean {
  return observation.deltaCollected <= 0 && observation.consecutiveEmptyScrolls >= observation.stableThreshold;
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function humanDelayMs(): number {
  return randomBetween(800, 2500);
}

export function searchTransitionDelayMs(): number {
  return randomBetween(2000, 5000);
}

export class BrowserController {
  constructor(private readonly deps: BrowserControllerDeps) {}

  getState(): BrowserState | null {
    return this.deps.getState();
  }

  async saveState(patch: Partial<BrowserState>): Promise<void> {
    await this.deps.saveState(patch);
  }

  async ensureAgentWindow(url?: string): Promise<AgentWindowInfo> {
    const state = this.deps.getState();
    if (state?.windowId) {
      const existing = await this.deps.driver.getWindow(state.windowId);
      console.log(`[WINDOW] existing window check: state.windowId=${state.windowId} found=${!!existing}`);
      if (existing && existing.tabId != null) {
        return existing;
      }
    }

    if (state?.windowId) {
      try {
        await browser.windows.remove(state.windowId);
      } catch {
        // window already gone
      }
      await this.deps.saveState({ windowId: null, tabId: null });
    }

    const targetUrl = url ?? 'about:blank';
    const created = await this.deps.driver.createWindow(targetUrl);
    await this.deps.saveState({ windowId: created.windowId, tabId: created.tabId });
    console.log(`[WINDOW] created new agent window: windowId=${created.windowId} tabId=${created.tabId} url=${targetUrl}`);
    return created;
  }

  async closeOtherLinkedInWindows(keepWindowId: number): Promise<void> {
    if (typeof browser === 'undefined' || !browser?.windows) return;
    try {
      const windows = await browser.windows.getAll({ windowTypes: ['normal'] });
      for (const win of windows) {
        if (win.id === keepWindowId || win.id == null) continue;
        try {
          const tabs = await browser.tabs.query({ windowId: win.id });
          const hasLinkedIn = tabs.some(
            (t) => t.url && (t.url.includes('linkedin.com') || t.url.includes('www.linkedin.com')),
          );
          console.log(`[WINDOW] closeOtherLinkedInWindows: win=${win.id} hasLinkedIn=${hasLinkedIn}`);
          if (hasLinkedIn) {
            await browser.windows.remove(win.id);
            console.log(`[WINDOW] closed window ${win.id} (contained LinkedIn tab)`);
          }
        } catch (error) {
          console.log(`[WINDOW] closeOtherLinkedInWindows: error for win=${win.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      console.log(`[WINDOW] closeOtherLinkedInWindows: enumeration error: ${error instanceof Error ? error.message : String(error)}`);
      // ignore window enumeration errors
    }
  }

  async navigate(tabId: number, url: string): Promise<void> {
    console.log(`[NAV] navigating tab=${tabId} to ${url}`);
    await this.deps.driver.navigate(tabId, url);
    await this.deps.saveState({ currentUrl: url });
    console.log(`[NAV] navigate done tab=${tabId} url=${url}`);
  }

  async waitForUrl(tabId: number, prefix: string, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const url = await this.deps.driver.getTabUrl(tabId);
      if (url && url.startsWith(prefix)) return true;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    const url = await this.deps.driver.getTabUrl(tabId);
    return !!url && url.startsWith(prefix);
  }

  async verifyNavigation(
    tabId: number,
    expectPrefix: string,
    timeoutMs: number,
  ): Promise<{ ok: boolean; url: string; reason: string }> {
    console.log(`[NAV] verifyNavigation: tab=${tabId} expect=${expectPrefix} timeout=${timeoutMs}ms`);
    const urlLoaded = await this.waitForUrl(tabId, expectPrefix, timeoutMs);
    console.log(`[NAV] verifyNavigation: urlLoaded=${urlLoaded}`);
    if (!urlLoaded) {
      const currentUrl = await this.deps.driver.getTabUrl(tabId);
      return {
        ok: false,
        url: currentUrl ?? '',
        reason: `Navigation timeout: expected URL starting with "${expectPrefix}" but got "${currentUrl}"`,
      };
    }

    if (isLinkedInUrl(expectPrefix) && this.deps.sendToTab) {
      const session = await verifyLinkedInSession({
        getTabId: () => tabId,
        sendToTab: this.deps.sendToTab,
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
      }, 5000);
      console.log(`[NAV] verifyNavigation: session check loggedIn=${session.loggedIn} reason=${session.reason}`);

      if (session.loggedIn === false) {
        return {
          ok: false,
          url: session.url,
          reason: `Logged out after navigation: ${session.reason}`,
        };
      }
    }

    const finalUrl = await this.deps.driver.getTabUrl(tabId);
    return { ok: true, url: finalUrl ?? '', reason: '' };
  }

  async humanDelay(): Promise<void> {
    const ms = this.deps.humanDelayMs ?? humanDelayMs();
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async searchTransitionDelay(): Promise<void> {
    const ms = this.deps.searchTransitionDelayMs ?? searchTransitionDelayMs();
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async screenshot(windowId: number): Promise<string | null> {
    return this.deps.driver.captureVisibleTab(windowId);
  }

  handleWindowRemoved(windowId: number): void {
    const state = this.deps.getState();
    if (state?.windowId === windowId) {
      void this.deps.saveState({ windowId: null, tabId: null });
    }
  }

  registerWindowRecovery(): () => void {
    return this.deps.driver.onWindowRemoved((windowId) => this.handleWindowRemoved(windowId));
  }
}
