import type {
  AlarmsPort,
  IdentityPort,
  BrowserEvents,
  BrowserPorts,
  BrowserTab,
  BrowserTabGroup,
  BrowserWindow,
  ContextMenuItem,
  ContextMenusPort,
  CreateTabOptions,
  TabChangeInfo,
  TabGroupsPort,
  TabsPort,
  WindowType,
  WindowsPort,
} from '../../src/ports/browser';
import { FakeCompanion } from './fake-companion';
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

/** Shape of a window for `restartBrowser` (what session restore brings back). */
export interface RestoredWindow {
  type?: WindowType;
  tabs: {
    url: string;
    pinned?: boolean;
    group?: { key: string; title: string; color: string; collapsed?: boolean };
  }[];
}

/**
 * Deterministic simulation of the subset of chrome.windows / tabs / tabGroups / contextMenus used
 * by the extension, including Chrome's invariants: pinned tabs precede unpinned tabs, group members
 * are contiguous, pinned tabs are never grouped and empty groups disappear.
 */
export class FakeBrowser implements BrowserPorts {
  readonly local = new MemoryStorage();
  readonly session = new MemoryStorage();
  readonly companion = new FakeCompanion();
  readonly launcherUrl = LAUNCHER_URL;
  readonly extensionOrigin = EXTENSION_ORIGIN;

  private nextWindowId = 1;
  private nextTabId = 100;
  private nextGroupId = 500;
  private focusedWindowId = -1;
  private readonly windowsById = new Map<number, WindowRecord>();
  private readonly tabsById = new Map<number, BrowserTab>();
  private readonly groupsById = new Map<number, BrowserTabGroup>();
  private listeners = new Map<string, Listener[]>();
  readonly menu = new Map<string, ContextMenuItem>();
  /** When set, windows.remove resolves but the window stays open (browser close prompt). */
  blockWindowClose = false;

  constructor() {
    this.local.onChange((keys) => this.emit('localStorageChanged', keys));
  }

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
    onTabGroupChanged: (cb) => this.on('tabGroupChanged', cb),
    onWindowFocusChanged: (cb) => this.on('windowFocusChanged', cb),
    onWindowBoundsChanged: (cb) => this.on('windowBoundsChanged', cb),
    onLocalStorageChanged: (cb) => this.on('localStorageChanged', cb),
    onStartup: (cb) => this.on('startup', cb),
    onContextMenuClicked: (cb) => this.on('contextMenuClicked', cb),
    onAlarm: (cb) => this.on('alarm', cb),
  };

  /** Answers web auth flows: (url, interactive) -> redirect URL, or throws. */
  authHandler: (url: string, interactive: boolean) => string = () => {
    throw new Error('No auth handler');
  };
  readonly authRequests: { url: string; interactive: boolean }[] = [];
  readonly identity: IdentityPort = {
    redirectUrl: 'https://testextensionid.chromiumapp.org/',
    launchWebAuthFlow: async (url, interactive) => {
      this.authRequests.push({ url, interactive });
      return this.authHandler(url, interactive);
    },
  };
  /** Explanation shown on the marked toolbar button, or null. */
  notice: string | null = null;
  readonly toolbar = {
    setNotice: async (text: string | null): Promise<void> => {
      this.notice = text;
    },
  };
  readonly alarmsSet = new Map<string, number>();
  readonly alarms: AlarmsPort = {
    create: async (name, period) => {
      this.alarmsSet.set(name, period);
    },
    clear: async (name) => {
      this.alarmsSet.delete(name);
    },
  };
  /** Network for providers; tests replace it (e.g. with the fake Drive). */
  fetch: typeof fetch = () => Promise.reject(new Error('No network in tests'));

  fireAlarm(name: string): void {
    this.emit('alarm', name);
  }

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
  /** Re-establishes invariants: pinned first, group members contiguous; refreshes indexes. */
  private reindex(win: WindowRecord): void {
    const ids = win.tabIds;
    const pinned = ids.filter((id) => this.tab(id).pinned);
    const rest: number[] = [];
    const placed = new Set<number>();
    for (const id of ids.filter((i) => !this.tab(i).pinned)) {
      const g = this.tab(id).groupId;
      if (g === -1) rest.push(id);
      else if (!placed.has(g)) {
        placed.add(g);
        rest.push(...ids.filter((i) => !this.tab(i).pinned && this.tab(i).groupId === g));
      }
    }
    win.tabIds = [...pinned, ...rest];
    win.tabIds.forEach((id, index) => {
      this.tab(id).index = index;
    });
  }
  private dropEmptyGroups(): void {
    for (const group of [...this.groupsById.values()]) {
      const used = [...this.tabsById.values()].some((t) => t.groupId === group.id);
      if (!used) {
        this.groupsById.delete(group.id);
        this.emit('tabGroupChanged', { id: group.id, windowId: group.windowId });
      }
    }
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
      state: 'normal',
      bounds: { left: w.id * 10, top: 0, width: 800, height: 600 },
      ...(populate ? { tabs: w.tabIds.map((id) => this.copyTab(this.tab(id))) } : {}),
    };
  }
  private setActive(win: WindowRecord, tabId: number): void {
    for (const id of win.tabIds) this.tab(id).active = id === tabId;
    this.emit('tabActivated', { tabId, windowId: win.id });
  }
  private setGroup(tabId: number, groupId: number): void {
    const t = this.tab(tabId);
    if (t.groupId === groupId) return;
    t.groupId = groupId;
    this.emit('tabUpdated', tabId, { groupId } satisfies TabChangeInfo, this.copyTab(t));
  }
  private removeTabInternal(tabId: number, isWindowClosing: boolean): void {
    const t = this.tab(tabId);
    const win = this.win(t.windowId);
    const wasActive = t.active;
    win.tabIds = win.tabIds.filter((id) => id !== tabId);
    this.tabsById.delete(tabId);
    this.reindex(win);
    this.emit('tabRemoved', tabId, { windowId: win.id, isWindowClosing });
    this.dropEmptyGroups();
    if (isWindowClosing) return;
    if (win.tabIds.length === 0) {
      this.windowsById.delete(win.id);
      this.emit('windowRemoved', win.id);
    } else if (wasActive) {
      this.setActive(win, win.tabIds[Math.min(t.index, win.tabIds.length - 1)] as number);
    }
  }
  private focus(windowId: number): void {
    if (this.focusedWindowId === windowId) return;
    this.focusedWindowId = windowId;
    this.emit('windowFocusChanged', windowId);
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
        win.tabIds = win.tabIds.filter((id) => id !== tabId);
        t.pinned = props.pinned;
        if (props.pinned) this.setGroup(tabId, -1);
        const boundary = win.tabIds.filter((id) => this.tab(id).pinned).length;
        win.tabIds.splice(boundary, 0, tabId);
        this.reindex(win);
        this.dropEmptyGroups();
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
    moveToWindow: async (tabId, windowId, index) => {
      this.moveTabToWindow(tabId, windowId, index);
    },
    ungroup: async (tabIds) => {
      for (const id of tabIds) this.ungroup(id);
    },
    group: async (tabIds, { windowId, groupId }) => {
      const first = this.tab(tabIds[0] as number);
      let group: BrowserTabGroup | undefined =
        groupId !== undefined ? this.groupsById.get(groupId) : undefined;
      if (groupId !== undefined && !group) throw new Error(`No group with id: ${groupId}.`);
      if (!group) {
        group = {
          id: this.nextGroupId++,
          windowId: windowId ?? first.windowId,
          title: '',
          color: 'grey',
          collapsed: false,
        };
        this.groupsById.set(group.id, group);
        this.emit('tabGroupChanged', { id: group.id, windowId: group.windowId });
      }
      for (const id of tabIds) {
        const t = this.tab(id);
        if (t.pinned) throw new Error('Cannot group pinned tabs');
        if (t.windowId !== group.windowId) this.moveTabToWindow(id, group.windowId);
        this.setGroup(id, group.id);
      }
      this.reindex(this.win(group.windowId));
      this.dropEmptyGroups();
      return group.id;
    },
  };

  readonly tabGroups: TabGroupsPort = {
    query: async (windowId) =>
      [...this.groupsById.values()].filter((g) => g.windowId === windowId).map((g) => ({ ...g })),
    update: async (groupId, props) => {
      const group = this.groupsById.get(groupId);
      if (!group) throw new Error(`No group with id: ${groupId}.`);
      Object.assign(group, props);
      this.emit('tabGroupChanged', { id: group.id, windowId: group.windowId });
    },
  };

  readonly contextMenus: ContextMenusPort = {
    removeAll: async () => {
      this.menu.clear();
    },
    create: async (item) => {
      if (this.menu.has(item.id)) throw new Error(`Duplicate menu id ${item.id}`);
      if (item.parentId && !this.menu.has(item.parentId))
        throw new Error(`No parent ${item.parentId}`);
      this.menu.set(item.id, { visible: true, enabled: true, ...item });
    },
    update: async (id, props) => {
      const item = this.menu.get(id);
      if (item) this.menu.set(id, { ...item, ...props });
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
      this.focus(windowId);
    },
    remove: async (windowId) => {
      this.win(windowId);
      if (!this.blockWindowClose) this.closeWindow(windowId);
    },
  };

  // ---------- simulation helpers (user actions) ----------
  allTabs(): BrowserTab[] {
    return [...this.tabsById.values()].map((t) => this.copyTab(t));
  }
  createWindow(urls: string[], type: WindowType = 'normal', focused = true): WindowRecord {
    const win: WindowRecord = { id: this.nextWindowId++, type, tabIds: [] };
    this.windowsById.set(win.id, win);
    this.emit('windowCreated', this.copyWindow(win, false));
    if (focused) this.focus(win.id);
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
      groupId: -1,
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

  focusWindow(windowId: number): void {
    this.win(windowId);
    this.focus(windowId);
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

  ungroup(tabId: number): void {
    this.setGroup(tabId, -1);
    this.reindex(this.win(this.tab(tabId).windowId));
    this.dropEmptyGroups();
  }

  /** Moves a tab to another window (detach + attach events). A moved tab leaves its group. */
  moveTabToWindow(tabId: number, windowId: number, index = -1): void {
    const t = this.tab(tabId);
    const from = this.win(t.windowId);
    const to = this.win(windowId);
    if (from.id === to.id) return;
    from.tabIds = from.tabIds.filter((id) => id !== tabId);
    t.groupId = -1;
    this.reindex(from);
    this.emit('tabDetached', tabId, { oldWindowId: from.id });
    t.windowId = to.id;
    t.active = false;
    to.tabIds.splice(this.clampIndex(to, t.pinned, index), 0, tabId);
    this.reindex(to);
    this.emit('tabAttached', tabId, { newWindowId: to.id });
    this.dropEmptyGroups();
  }

  clickMenu(menuItemId: string, tabId: number): void {
    this.emit('contextMenuClicked', { menuItemId }, this.copyTab(this.tab(tabId)));
  }

  /**
   * Simulates a browser restart with session restore: every window, tab and group disappears
   * without events (the service worker is gone), session storage and listeners are cleared, the
   * given windows are restored with new ids (firing creation events) and onStartup fires.
   * Call before creating the new background instance; then call `emitStartup()`.
   */
  restartBrowser(restored: RestoredWindow[]): number[] {
    this.listeners = new Map();
    this.windowsById.clear();
    this.tabsById.clear();
    this.groupsById.clear();
    this.menu.clear();
    this.session.clear();
    this.focusedWindowId = -1;
    this.nextWindowId += 1000;
    this.local.onChange((keys) => this.emit('localStorageChanged', keys));
    this.pendingRestore = restored;
    return [];
  }

  /** How often the extension restarted itself. Create a new background instance afterwards. */
  extensionRestarts = 0;
  /** Like chrome.runtime.reload(): the extension's tabs close and nobody is listening. */
  restartExtension = (): void => {
    this.extensionRestarts++;
    this.listeners = new Map();
    this.session.clear();
    this.menu.clear();
    this.companion.current?.close();
    this.companion.usable = true;
    for (const tab of [...this.tabsById.values()])
      if (tab.url?.startsWith(EXTENSION_ORIGIN)) this.removeTabInternal(tab.id, false);
    this.local.onChange((keys) => this.emit('localStorageChanged', keys));
  };

  private pendingRestore: RestoredWindow[] = [];

  /** Restores the windows given to `restartBrowser` (events fire) and returns their ids. */
  restoreSession(): number[] {
    const ids: number[] = [];
    for (const spec of this.pendingRestore) {
      const win: WindowRecord = {
        id: this.nextWindowId++,
        type: spec.type ?? 'normal',
        tabIds: [],
      };
      this.windowsById.set(win.id, win);
      this.emit('windowCreated', this.copyWindow(win, false));
      this.focus(win.id);
      const groups = new Map<string, number>();
      spec.tabs.forEach((t, i) => {
        const tab = this.createTab({
          windowId: win.id,
          url: t.url,
          pinned: t.pinned ?? false,
          active: i === spec.tabs.length - 1,
        });
        if (t.group) {
          let gid = groups.get(t.group.key);
          if (gid === undefined) {
            gid = this.nextGroupId++;
            groups.set(t.group.key, gid);
            this.groupsById.set(gid, {
              id: gid,
              windowId: win.id,
              title: t.group.title,
              color: t.group.color,
              collapsed: t.group.collapsed ?? false,
            });
          }
          this.setGroup(tab.id, gid);
        }
      });
      this.reindex(win);
      ids.push(win.id);
    }
    this.pendingRestore = [];
    return ids;
  }

  emitStartup(): void {
    this.emit('startup');
  }

  // ---------- inspection ----------
  tabsOf(windowId: number): BrowserTab[] {
    return this.win(windowId).tabIds.map((id) => this.copyTab(this.tab(id)));
  }
  urlsOf(windowId: number, includeLauncher = false): string[] {
    return this.tabsOf(windowId)
      .filter((t) => includeLauncher || !t.url?.startsWith(LAUNCHER_URL))
      .map((t) => t.url ?? '');
  }
  groupsOf(windowId: number): BrowserTabGroup[] {
    return [...this.groupsById.values()]
      .filter((g) => g.windowId === windowId)
      .map((g) => ({ ...g }));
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
