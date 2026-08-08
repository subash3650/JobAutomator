import type { AgentWindowInfo, WindowDriver } from './types';

function windowInfo(windowId: number, tabId: number | null): AgentWindowInfo {
  return { windowId, tabId };
}

export function createChromeWindowDriver(): WindowDriver {
  return {
    async createWindow(url: string): Promise<AgentWindowInfo> {
      const win = await browser.windows.create({ url, type: 'normal', state: 'normal' });
      const tabs = win?.id != null ? await browser.tabs.query({ windowId: win.id }) : [];
      const tabId = tabs[0]?.id ?? null;
      return windowInfo(win?.id ?? -1, tabId);
    },

    async getWindow(windowId: number): Promise<AgentWindowInfo | null> {
      try {
        const win = await browser.windows.get(windowId);
        const tabs = win?.id != null ? await browser.tabs.query({ windowId: win.id }) : [];
        const tabId = tabs[0]?.id ?? null;
        return windowInfo(win?.id ?? windowId, tabId);
      } catch {
        return null;
      }
    },

    async navigate(tabId: number, url: string): Promise<void> {
      await browser.tabs.update(tabId, { url });
    },

    async getTabUrl(tabId: number): Promise<string | null> {
      try {
        const tab = await browser.tabs.get(tabId);
        return tab.url ?? null;
      } catch {
        return null;
      }
    },

    async captureVisibleTab(windowId: number): Promise<string | null> {
      try {
        return await browser.tabs.captureVisibleTab(windowId, { format: 'png' });
      } catch {
        return null;
      }
    },

    onWindowRemoved(cb: (windowId: number) => void): () => void {
      const listener = (windowId: number): void => cb(windowId);
      browser.windows.onRemoved.addListener(listener);
      return () => browser.windows.onRemoved.removeListener(listener);
    },
  };
}
