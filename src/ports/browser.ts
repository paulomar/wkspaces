/**
 * Narrow views of the browser APIs used by OpenWorkspaces. Background services depend only on
 * these interfaces; `chrome-adapter.ts` implements them for real browsers and
 * `tests/support/fake-browser.ts` simulates them for tests.
 */

export interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export type WindowType = 'normal' | 'popup' | 'panel' | 'app' | 'devtools';

export interface BrowserTab {
  id: number;
  windowId: number;
  index: number;
  url?: string;
  pendingUrl?: string;
  title?: string;
  pinned: boolean;
  active: boolean;
  status?: 'loading' | 'complete' | 'unloaded';
}

export interface BrowserWindow {
  id: number;
  type: WindowType;
  focused: boolean;
  tabs?: BrowserTab[];
}

export interface CreateTabOptions {
  windowId: number;
  url?: string;
  index?: number;
  pinned?: boolean;
  active?: boolean;
}

export interface TabsPort {
  query(filter: { windowId?: number }): Promise<BrowserTab[]>;
  get(tabId: number): Promise<BrowserTab>;
  create(options: CreateTabOptions): Promise<BrowserTab>;
  update(
    tabId: number,
    props: { active?: boolean; pinned?: boolean; url?: string },
  ): Promise<BrowserTab>;
  move(tabId: number, index: number): Promise<void>;
  remove(tabIds: number | number[]): Promise<void>;
}

export interface WindowsPort {
  get(windowId: number, populate?: boolean): Promise<BrowserWindow>;
  getAll(populate?: boolean): Promise<BrowserWindow[]>;
  create(options: { urls?: string[]; focused?: boolean }): Promise<BrowserWindow>;
  focus(windowId: number): Promise<void>;
}

export interface TabChangeInfo {
  url?: string;
  title?: string;
  status?: string;
  pinned?: boolean;
}

/** Subscription surface for browser events (subset of chrome.tabs / chrome.windows events). */
export interface BrowserEvents {
  onWindowCreated(cb: (win: BrowserWindow) => void): void;
  onWindowRemoved(cb: (windowId: number) => void): void;
  onTabCreated(cb: (tab: BrowserTab) => void): void;
  onTabUpdated(cb: (tabId: number, change: TabChangeInfo, tab: BrowserTab) => void): void;
  onTabRemoved(
    cb: (tabId: number, info: { windowId: number; isWindowClosing: boolean }) => void,
  ): void;
  onTabMoved(cb: (tabId: number, info: { windowId: number }) => void): void;
  onTabAttached(cb: (tabId: number, info: { newWindowId: number }) => void): void;
  onTabDetached(cb: (tabId: number, info: { oldWindowId: number }) => void): void;
  onTabActivated(cb: (info: { tabId: number; windowId: number }) => void): void;
}

export interface BrowserPorts {
  local: StorageArea;
  session: StorageArea;
  tabs: TabsPort;
  windows: WindowsPort;
  events: BrowserEvents;
  /** Absolute URL of the launcher page, e.g. chrome-extension://<id>/launcher.html */
  launcherUrl: string;
  /** Origin of the extension, e.g. chrome-extension://<id>/ */
  extensionOrigin: string;
}
