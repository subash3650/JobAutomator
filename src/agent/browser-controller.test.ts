import { describe, expect, it } from 'vitest';
import { BrowserController, isScrollStable } from '@/src/agent/browser-controller';
import type { AgentWindowInfo, WindowDriver } from '@/src/agent/types';
import type { BrowserState } from '@/src/shared/types';

function makeState(overrides: Partial<BrowserState> = {}): BrowserState {
  return {
    version: 1,
    sessionId: 'session-1',
    active: true,
    phase: 'idle',
    windowId: null,
    tabId: null,
    currentUrl: '',
    currentJobId: null,
    resumePoint: '',
    lastHeartbeat: 0,
    startedAt: 0,
    configHash: '',
    lastError: null,
    ...overrides,
  };
}

class FakeDriver implements WindowDriver {
  windows = new Map<number, AgentWindowInfo>();
  urls = new Map<number, string>();
  removedCb: ((windowId: number) => void) | null = null;
  private nextId = 1;

  async createWindow(url: string): Promise<AgentWindowInfo> {
    const windowId = this.nextId++;
    const tabId = this.nextId++;
    this.windows.set(windowId, { windowId, tabId });
    this.urls.set(tabId, url);
    return { windowId, tabId };
  }

  async getWindow(windowId: number): Promise<AgentWindowInfo | null> {
    return this.windows.get(windowId) ?? null;
  }

  async navigate(tabId: number, url: string): Promise<void> {
    this.urls.set(tabId, url);
  }

  async getTabUrl(tabId: number): Promise<string | null> {
    return this.urls.get(tabId) ?? null;
  }

  async captureVisibleTab(): Promise<string | null> {
    return 'data:image/png;base64,abc';
  }

  onWindowRemoved(cb: (windowId: number) => void): () => void {
    this.removedCb = cb;
    return () => {
      this.removedCb = null;
    };
  }

  fireRemoved(windowId: number): void {
    this.removedCb?.(windowId);
  }
}

function makeController(
  driver: WindowDriver,
  initial: Partial<BrowserState> = {},
): { controller: BrowserController; getState: () => BrowserState } {
  let state = makeState(initial);
  const controller = new BrowserController({
    driver,
    getState: () => state,
    saveState: async (patch) => {
      state = { ...state, ...patch };
    },
    humanDelayMs: 0,
    searchTransitionDelayMs: 0,
  });
  return { controller, getState: () => state };
}

describe('BrowserController', () => {
  it('creates the agent window and persists it', async () => {
    const driver = new FakeDriver();
    const { controller, getState } = makeController(driver);
    const win = await controller.ensureAgentWindow();
    expect(win.windowId).toBeGreaterThan(0);
    expect(getState().windowId).toBe(win.windowId);
    expect(getState().tabId).toBe(win.tabId);
  });

  it('reuses the existing window when it is still alive', async () => {
    const driver = new FakeDriver();
    const first = await driver.createWindow('about:blank');
    const { controller, getState } = makeController(driver, { windowId: first.windowId, tabId: first.tabId });
    const win = await controller.ensureAgentWindow();
    expect(win.windowId).toBe(first.windowId);
    expect(getState().windowId).toBe(first.windowId);
    expect(driver.windows.size).toBe(1);
  });

  it('recreates the window when the previous one was closed', async () => {
    const driver = new FakeDriver();
    const closed = await driver.createWindow('about:blank');
    driver.windows.delete(closed.windowId);
    const { controller, getState } = makeController(driver, { windowId: closed.windowId, tabId: closed.tabId });
    const win = await controller.ensureAgentWindow();
    expect(win.windowId).not.toBe(closed.windowId);
    expect(getState().windowId).toBe(win.windowId);
    expect(driver.windows.has(win.windowId)).toBe(true);
  });

  it('recreates the window when the reused window has no tab', async () => {
    const driver = new FakeDriver();
    const stale = await driver.createWindow('about:blank');
    driver.windows.set(stale.windowId, { windowId: stale.windowId, tabId: null });
    const { controller, getState } = makeController(driver, { windowId: stale.windowId, tabId: stale.tabId });
    const win = await controller.ensureAgentWindow();
    expect(win.windowId).not.toBe(stale.windowId);
    expect(win.tabId).not.toBeNull();
    expect(getState().windowId).toBe(win.windowId);
    expect(getState().tabId).toBe(win.tabId);
  });

  it('clears the persisted window when it is removed', async () => {
    const driver = new FakeDriver();
    const created = await driver.createWindow('about:blank');
    const { controller, getState } = makeController(driver, { windowId: created.windowId, tabId: created.tabId });
    controller.handleWindowRemoved(created.windowId);
    expect(getState().windowId).toBeNull();
    expect(getState().tabId).toBeNull();
  });

  it('ignores removal of unrelated windows', async () => {
    const driver = new FakeDriver();
    const created = await driver.createWindow('about:blank');
    const { controller, getState } = makeController(driver, { windowId: created.windowId, tabId: created.tabId });
    controller.handleWindowRemoved(999);
    expect(getState().windowId).toBe(created.windowId);
  });

  it('wires driver onRemoved to state cleanup', async () => {
    const driver = new FakeDriver();
    const created = await driver.createWindow('about:blank');
    const { controller, getState } = makeController(driver, { windowId: created.windowId, tabId: created.tabId });
    const unsubscribe = controller.registerWindowRecovery();
    driver.fireRemoved(created.windowId);
    expect(getState().windowId).toBeNull();
    unsubscribe();
  });

  it('navigates and records the url', async () => {
    const driver = new FakeDriver();
    const { controller, getState } = makeController(driver);
    const created = await driver.createWindow('about:blank');
    await controller.navigate(created.tabId!, 'https://www.linkedin.com/jobs/');
    expect(driver.urls.get(created.tabId!)).toBe('https://www.linkedin.com/jobs/');
    expect(getState().currentUrl).toBe('https://www.linkedin.com/jobs/');
  });

  it('waits for a url prefix and times out', async () => {
    const driver = new FakeDriver();
    const { controller } = makeController(driver);
    const created = await driver.createWindow('about:blank');

    const pending = controller.waitForUrl(created.tabId!, 'https://www.linkedin.com', 2000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    void driver.navigate(created.tabId!, 'https://www.linkedin.com/jobs/');
    expect(await pending).toBe(true);

    expect(await controller.waitForUrl(created.tabId!, 'https://boards.greenhouse.io', 50)).toBe(false);
  });

  it('captures a screenshot of the window', async () => {
    const driver = new FakeDriver();
    const { controller } = makeController(driver);
    const created = await driver.createWindow('about:blank');
    expect(await controller.screenshot(created.windowId)).toBe('data:image/png;base64,abc');
  });
});

describe('isScrollStable', () => {
  it('is stable only after enough consecutive empty scrolls', () => {
    expect(isScrollStable({ deltaCollected: 5, consecutiveEmptyScrolls: 1, stableThreshold: 3 })).toBe(false);
    expect(isScrollStable({ deltaCollected: 0, consecutiveEmptyScrolls: 2, stableThreshold: 3 })).toBe(false);
    expect(isScrollStable({ deltaCollected: 0, consecutiveEmptyScrolls: 3, stableThreshold: 3 })).toBe(true);
  });
});
