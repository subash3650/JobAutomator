export interface KVStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export interface AgentWindowInfo {
  windowId: number;
  tabId: number | null;
}

export interface WindowDriver {
  createWindow(url: string): Promise<AgentWindowInfo>;
  getWindow(windowId: number): Promise<AgentWindowInfo | null>;
  navigate(tabId: number, url: string): Promise<void>;
  getTabUrl(tabId: number): Promise<string | null>;
  captureVisibleTab(windowId: number): Promise<string | null>;
  onWindowRemoved(cb: (windowId: number) => void): () => void;
}
