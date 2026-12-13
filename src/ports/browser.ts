/**
 * Narrow views of the browser APIs used by OpenWorkspaces. Background services depend only on
 * these interfaces; `chrome-adapter.ts` implements them for real browsers and
 * `tests/support/fake-browser.ts` simulates them for tests.
 */

import type { ResolvedIcon } from '../domain/icons';

export interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** Bytes used by the given keys (key + JSON value, as the browser counts them). */
  getBytesInUse(keys: string[]): Promise<number>;
}

export type WindowType = 'normal' | 'popup' | 'panel' | 'app' | 'devtools';

export interface BrowserTab {
  id: number;
  windowId: number;
  index: number;
  /** Live group id, -1 when not grouped. */
  groupId: number;
  url?: string;
  pendingUrl?: string;
  title?: string;
  pinned: boolean;
  active: boolean;
  status?: 'loading' | 'complete' | 'unloaded';
}

export interface WindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BrowserWindow {
  id: number;
  type: WindowType;
  focused: boolean;
  /** normal, minimized, maximized or fullscreen. */
  state: string;
  bounds: WindowBounds;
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
  /** Moves a tab to another window (appended at `index`, -1 = end). */
  moveToWindow(tabId: number, windowId: number, index: number): Promise<void>;
  /** Groups tabs (into `groupId` when given) and returns the live group id. */
  group(tabIds: number[], options: { windowId?: number; groupId?: number }): Promise<number>;
  /** Removes tabs from their groups (empty groups disappear). */
  ungroup(tabIds: number[]): Promise<void>;
}

export interface BrowserTabGroup {
  id: number;
  windowId: number;
  title: string;
  color: string;
  collapsed: boolean;
}

export interface TabGroupsPort {
  query(windowId: number): Promise<BrowserTabGroup[]>;
  update(
    groupId: number,
    props: { title?: string; color?: string; collapsed?: boolean },
  ): Promise<void>;
}

export interface ContextMenuItem {
  id: string;
  title: string;
  parentId?: string;
  contexts?: string[];
  visible?: boolean;
  enabled?: boolean;
}

export interface ContextMenusPort {
  removeAll(): Promise<void>;
  create(item: ContextMenuItem): Promise<void>;
  update(
    id: string,
    props: { title?: string; visible?: boolean; enabled?: boolean },
  ): Promise<void>;
}

export interface WindowsPort {
  get(windowId: number, populate?: boolean): Promise<BrowserWindow>;
  getAll(populate?: boolean): Promise<BrowserWindow[]>;
  create(options: { urls?: string[]; focused?: boolean }): Promise<BrowserWindow>;
  focus(windowId: number): Promise<void>;
  remove(windowId: number): Promise<void>;
}

export interface TabChangeInfo {
  url?: string;
  title?: string;
  status?: string;
  pinned?: boolean;
  groupId?: number;
}

export interface IdentityPort {
  /** Redirect URL registered for the OAuth client (https://<id>.chromiumapp.org/). */
  readonly redirectUrl: string;
  /** Runs a web auth flow and resolves with the final redirect URL. */
  launchWebAuthFlow(url: string, interactive: boolean): Promise<string>;
}

export interface ToolbarPort {
  /** Marks the extension's toolbar button and explains why; null = no mark. */
  setNotice(text: string | null): Promise<void>;
}

export interface AlarmsPort {
  create(name: string, periodInMinutes: number): Promise<void>;
  clear(name: string): Promise<void>;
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
  /** Any create/update/remove/move of a tab group. */
  onTabGroupChanged(cb: (group: { id: number; windowId: number }) => void): void;
  onWindowFocusChanged(cb: (windowId: number) => void): void;
  onWindowBoundsChanged(cb: (windowId: number) => void): void;
  /** chrome.storage.local changes (keys changed). */
  onLocalStorageChanged(cb: (keys: string[]) => void): void;
  /** Browser (profile) startup - not fired on service-worker wake-ups. */
  onStartup(cb: () => void): void;
  onContextMenuClicked(
    cb: (info: { menuItemId: string }, tab: BrowserTab | undefined) => void,
  ): void;
  onAlarm(cb: (name: string) => void): void;
}

/** A running copy of the companion app. */
export interface CompanionConnection {
  send(message: object): void;
  onMessage(cb: (message: unknown) => void): void;
  /** The app ended or could not be started. Not called after `close`. */
  onDisconnect(cb: (reason: string) => void): void;
  close(): void;
}

export interface CompanionPort {
  /** The user allowed the extension to talk to the app. */
  permitted(): Promise<boolean>;
  /**
   * False when the permission was granted after this context started: only a restarted extension
   * can talk to the app.
   */
  available(): boolean;
  connect(): CompanionConnection;
  /** Draws a workspace icon as a PNG (base64). */
  renderIcon(icon: ResolvedIcon, color: string): Promise<string>;
}

export interface BrowserPorts {
  local: StorageArea;
  session: StorageArea;
  tabs: TabsPort;
  windows: WindowsPort;
  tabGroups: TabGroupsPort;
  contextMenus: ContextMenusPort;
  identity: IdentityPort;
  alarms: AlarmsPort;
  toolbar: ToolbarPort;
  companion: CompanionPort;
  /** Restarts the extension. Closes its own pages. */
  restartExtension(): void;
  /** fetch for network providers (injectable for tests). */
  fetch: typeof fetch;
  events: BrowserEvents;
  /** Absolute URL of the launcher page, e.g. chrome-extension://<id>/launcher.html */
  launcherUrl: string;
  /** Origin of the extension, e.g. chrome-extension://<id>/ */
  extensionOrigin: string;
}
