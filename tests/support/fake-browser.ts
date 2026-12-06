import type {
  BrowserEvents,
  BrowserPorts,
  BrowserTab,
  BrowserWindow,
  CreateTabOptions,
  TabChangeInfo,
  TabsPort,
  WindowType,
  WindowsPort,
} from '../../src/ports/browser';
import { MemoryStorage } from './memory-storage';

export const EXTENSION_ORIGIN = 'chrome-extension://testextensionid/';
export const LAUNCHER_URL = `${EXTENSION_ORIGIN}launcher.html`;
export const NEW_TAB_URL = 'chrome://newtab/';

interface WindowRecord {
  id: number;
  type: WindowType;
  tabIds: number[];
}

type Listener = (...args: never[]) => void;

/**
 * Deterministic simulation of the subset of chrome.windows / chrome.tabs used by the extension,
 * including Chrome's rule that pinned tabs always precede unpinned tabs.
 */
export class FakeBrowser implements BrowserPorts {
  readonly local = new MemoryStorage();
  readonly session = new MemoryStorage();
  readonly launcherUrl = LAUNCHER_URL;
  readonly extensionOrigin = EXTENSION_ORIGIN;

  private nextWindowId = 1;
  private nextTabId = 100;
  private focusedWindowId = -1;
  private readonly windowsById = new Map<number, WindowRecord>();
  private readonly tabsById = new Map<number, BrowserTab>();
  private readonly listeners = new Map<string, Listener[]>();

  // ---------- events ----------
  private on(name: string, cb: Listener): void {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), cb]);
  }
  private emit(name: string, ...args: unknown[]): void {
    for (const cb of this.listeners.get(name) ?? []) (cb as (...a: unknown[]) => void)(...args);
  }

  readonly events: BrowserEvents = {
    onWindowCreated: (cb) => this.on('windowCreated', cb),
    onWindowRemoved: (cb) => this.on('windowRemoved', cb),
    onTabCreated: (cb) => this.on('tabCreated', cb),
    onTabUpdated: (cb) => this.on('tabUpdated', cb),
    onTabRemoved: (cb) => this.on('tabRemoved', cb),
    onTabMoved: (cb) => this.on('tabMoved', cb),
    onTabAttached: (cb) => this.on('tabAttached', cb),
    onTabDetached: (cb) => this.on('tabDetached', cb),
    onTabActivated: (cb) => this.on('tabActivated', cb),
  };

  // ---------- internals ----------
  private win(id: number): WindowRecord {
    const w = this.windowsById.get(id);
    if (!w) throw new Error(`No window with id: ${id}.`);
    return w;
  }
  private tab(id: number): BrowserTab {
    const t = this.tabsById.get(id);
    if (!t) throw new Error(`No tab with id: ${id}.`);
    return t;
  }
  private reindex(win: WindowRecord): void {
    const pinned = win.tabIds.filter((id) => this.tab(id).pinned);
    const unpinned = win.tabIds.filter((id) => !this.tab(id).pinned);
    win.tabIds = [...pinned, ...unpinned];
    win.tabIds.forEach((id, index) => {
      this.tab(id).index = index;
    });
  }
  private clampIndex(
    win: WindowRecord,
    pinned: boolean,
    index: number | undefined,
    excludeId?: number,
  ): number {
    const ids = win.tabIds.filter((id) => id !== excludeId);
    const pinnedCount = ids.filter((id) => this.tab(id).pinned).length;
    const min = pinned ? 0 : pinnedCount;
    const max = pinned ? pinnedCount : ids.length;
    const wanted = index === undefined || index < 0 ? max : index;
    return Math.min(Math.max(wanted, min), max);
  }
  private copyTab(t: BrowserTab): BrowserTab {
    return { ...t };
  }
  private copyWindow(w: WindowRecord, populate: boolean): BrowserWindow {
    return {
      id: w.id,
      type: w.type,
      focused: w.id === this.focusedWindowId,
      ...(populate ? { tabs: w.tabIds.map((id) => this.copyTab(this.tab(id))) } : {}),
    };
  }
  private setActive(win: WindowRecord, tabId: number): void {
    for (const id of win.tabIds) this.tab(id).active = id === tabId;
    this.emit('tabActivated', { tabId, windowId: win.id });
  }
  private removeTabInternal(tabId: number, isWindowClosing: boolean): void {
    const t = this.tab(tabId);
    const win = this.win(t.windowId);
    const wasActive = t.active;
    win.tabIds = win.tabIds.filter((id) => id !== tabId);
    this.tabsById.delete(tabId);
    this.reindex(win);
    this.emit('tabRemoved', tabId, { windowId: win.id, isWindowClosing });
    if (isWindowClosing) return;
    if (win.tabIds.length === 0) {
      this.windowsById.delete(win.id);
      this.emit('windowRemoved', win.id);
    } else if (wasActive) {
      this.setActive(win, win.tabIds[Math.min(t.index, win.tabIds.length - 1)] as number);
    }
  }

  // ---------- ports ----------
  readonly tabs: TabsPort = {
    query: async ({ windowId }) =>
      [...this.tabsById.values()]
        .filter((t) => windowId === undefined || t.windowId === windowId)
        .sort((a, b) => a.windowId - b.windowId || a.index - b.index)
        .map((t) => this.copyTab(t)),
    get: async (tabId) => this.copyTab(this.tab(tabId)),
    create: async (options) => this.copyTab(this.createTab(options)),
    update: async (tabId, props) => {
      const t = this.tab(tabId);
      const win = this.win(t.windowId);
      if (props.pinned !== undefined && props.pinned !== t.pinned) {
        // Chrome moves a newly (un)pinned tab to the boundary between pinned and unpinned tabs.
        win.tabIds = win.tabIds.filter((id) => id !== tabId);
        t.pinned = props.pinned;
        const boundary = win.tabIds.filter((id) => this.tab(id).pinned).length;
        win.tabIds.splice(props.pinned ? boundary : boundary, 0, tabId);
        this.reindex(win);
        this.emit('tabUpdated', tabId, { pinned: props.pinned }, this.copyTab(t));
      }
      if (props.url !== undefined) this.navigate(tabId, props.url);
      if (props.active) this.setActive(win, tabId);
      return this.copyTab(t);
    },
    move: async (tabId, index) => {
      const t = this.tab(tabId);
      const win = this.win(t.windowId);
      const target = this.clampIndex(win, t.pinned, index, tabId);
      win.tabIds = win.tabIds.filter((id) => id !== tabId);
      win.tabIds.splice(target, 0, tabId);
      this.reindex(win);
      this.emit('tabMoved', tabId, { windowId: win.id });
    },
    remove: async (ids) => {
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        if (this.tabsById.has(id)) this.removeTabInternal(id, false);
      }
    },
  };

  readonly windows: WindowsPort = {
    get: async (windowId, populate = false) => this.copyWindow(this.win(windowId), populate),
    getAll: async (populate = false) =>
      [...this.windowsById.values()].map((w) => this.copyWindow(w, populate)),
    create: async ({ urls, focused }) =>
      this.copyWindow(this.createWindow(urls ?? [], 'normal', focused), false),
    focus: async (windowId) => {
      this.win(windowId);
      this.focusedWindowId = windowId;
    },
  };

  // ---------- simulation helpers (user actions) ----------
  createWindow(urls: string[], type: WindowType = 'normal', focused = true): WindowRecord {
    const win: WindowRecord = { id: this.nextWindowId++, type, tabIds: [] };
    this.windowsById.set(win.id, win);
    if (focused) this.focusedWindowId = win.id;
    this.emit('windowCreated', this.copyWindow(win, false));
    const list = urls.length > 0 ? urls : [NEW_TAB_URL];
    list.forEach((url, i) => this.createTab({ windowId: win.id, url, active: i === 0 }));
    return win;
  }

  createTab(options: CreateTabOptions): BrowserTab {
    const win = this.win(options.windowId);
    const pinned = options.pinned ?? false;
    const url = options.url ?? NEW_TAB_URL;
    const tab: BrowserTab = {
      id: this.nextTabId++,
      windowId: win.id,
      index: 0,
      url,
      title: url.startsWith('http') ? `Title of ${url}` : url,
      pinned,
      active: false,
      status: 'complete',
    };
    this.tabsById.set(tab.id, tab);
    win.tabIds.splice(this.clampIndex(win, pinned, options.index), 0, tab.id);
    this.reindex(win);
    this.emit('tabCreated', this.copyTab(tab));
    if (options.active ?? true) this.setActive(win, tab.id);
    return tab;
  }

  navigate(tabId: number, url: string, title = `Title of ${url}`): void {
    const t = this.tab(tabId);
    t.url = url;
    t.title = title;
    this.emit(
      'tabUpdated',
      tabId,
      { url, status: 'loading' } satisfies TabChangeInfo,
      this.copyTab(t),
    );
    this.emit(
      'tabUpdated',
      tabId,
      { title, status: 'complete' } satisfies TabChangeInfo,
      this.copyTab(t),
    );
  }

  activate(tabId: number): void {
    const t = this.tab(tabId);
    this.setActive(this.win(t.windowId), tabId);
  }

  closeTab(tabId: number): void {
    this.removeTabInternal(tabId, false);
  }

  closeWindow(windowId: number): void {
    const win = this.win(windowId);
    for (const id of [...win.tabIds]) this.removeTabInternal(id, true);
    this.windowsById.delete(windowId);
    this.emit('windowRemoved', windowId);
  }

  /** Moves a tab to another window (detach + attach events). */
  moveTabToWindow(tabId: number, windowId: number, index = -1): void {
    const t = this.tab(tabId);
    const from = this.win(t.windowId);
    const to = this.win(windowId);
    from.tabIds = from.tabIds.filter((id) => id !== tabId);
    this.reindex(from);
    this.emit('tabDetached', tabId, { oldWindowId: from.id });
    t.windowId = to.id;
    t.active = false;
    to.tabIds.splice(this.clampIndex(to, t.pinned, index), 0, tabId);
    this.reindex(to);
    this.emit('tabAttached', tabId, { newWindowId: to.id });
  }

  // ---------- inspection ----------
  tabsOf(windowId: number): BrowserTab[] {
    return this.win(windowId).tabIds.map((id) => this.copyTab(this.tab(id)));
  }
  urlsOf(windowId: number, includeLauncher = false): string[] {
    return this.tabsOf(windowId)
      .filter((t) => includeLauncher || t.url !== LAUNCHER_URL)
      .map((t) => t.url ?? '');
  }
  windowIds(): number[] {
    return [...this.windowsById.keys()];
  }
  hasWindow(windowId: number): boolean {
    return this.windowsById.has(windowId);
  }
  get focusedWindow(): number {
    return this.focusedWindowId;
  }
}
