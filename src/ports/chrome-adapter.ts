import type {
  AlarmsPort,
  BrowserEvents,
  IdentityPort,
  ContextMenusPort,
  TabGroupsPort,
  BrowserPorts,
  BrowserTab,
  BrowserWindow,
  StorageArea,
  TabsPort,
  WindowsPort,
} from './browser';

/* c8 ignore start -- thin pass-through to chrome.* APIs, exercised by the E2E suite */

function toTab(tab: chrome.tabs.Tab): BrowserTab {
  return {
    id: tab.id ?? -1,
    windowId: tab.windowId,
    index: tab.index,
    groupId: tab.groupId ?? -1,
    url: tab.url,
    pendingUrl: tab.pendingUrl,
    title: tab.title,
    pinned: tab.pinned,
    active: tab.active,
    status: tab.status as BrowserTab['status'],
  };
}

function toWindow(win: chrome.windows.Window): BrowserWindow {
  return {
    id: win.id ?? -1,
    type: (win.type ?? 'normal') as BrowserWindow['type'],
    focused: win.focused,
    tabs: win.tabs?.map(toTab),
  };
}

function storageArea(area: chrome.storage.StorageArea): StorageArea {
  return {
    get: (keys) => area.get(keys),
    set: (items) => area.set(items),
    remove: (keys) => area.remove(keys),
    getBytesInUse: (keys) => area.getBytesInUse(keys),
  };
}

const tabs: TabsPort = {
  query: async (filter) => (await chrome.tabs.query(filter)).map(toTab),
  get: async (id) => toTab(await chrome.tabs.get(id)),
  create: async (o) => toTab(await chrome.tabs.create(o)),
  update: async (id, props) => {
    const tab = await chrome.tabs.update(id, props);
    if (!tab) throw new Error(`Tab ${id} not found`);
    return toTab(tab);
  },
  move: async (id, index) => {
    await chrome.tabs.move(id, { index });
  },
  remove: async (ids) => {
    await chrome.tabs.remove(ids as number[]);
  },
  moveToWindow: async (id, windowId, index) => {
    await chrome.tabs.move(id, { windowId, index });
  },
  group: async (tabIds, { windowId, groupId }) =>
    chrome.tabs.group({
      tabIds: tabIds as [number, ...number[]],
      ...(groupId !== undefined ? { groupId } : { createProperties: { windowId } }),
    }),
  ungroup: async (tabIds) => {
    if (tabIds.length > 0) await chrome.tabs.ungroup(tabIds as [number, ...number[]]);
  },
};

const tabGroups: TabGroupsPort = {
  query: async (windowId) =>
    (await chrome.tabGroups.query({ windowId })).map((g) => ({
      id: g.id,
      windowId: g.windowId,
      title: g.title ?? '',
      color: g.color,
      collapsed: g.collapsed,
    })),
  update: async (groupId, props) => {
    await chrome.tabGroups.update(groupId, props as chrome.tabGroups.UpdateProperties);
  },
};

const contextMenus: ContextMenusPort = {
  removeAll: () => chrome.contextMenus.removeAll(),
  create: (item) =>
    new Promise<void>((resolve) => {
      chrome.contextMenus.create(item as chrome.contextMenus.CreateProperties, () => {
        void chrome.runtime.lastError; // duplicate ids after SW restart are harmless
        resolve();
      });
    }),
  update: async (id, props) => {
    await chrome.contextMenus.update(id, props).catch(() => undefined);
  },
};

const windows: WindowsPort = {
  get: async (id, populate = false) => toWindow(await chrome.windows.get(id, { populate })),
  getAll: async (populate = false) => (await chrome.windows.getAll({ populate })).map(toWindow),
  create: async ({ urls, focused }) => {
    const created = await chrome.windows.create({
      ...(urls && urls.length > 0 ? { url: urls } : {}),
      focused,
      type: 'normal',
    });
    if (!created) throw new Error('Window creation failed');
    return toWindow(created);
  },
  focus: async (id) => {
    await chrome.windows.update(id, { focused: true });
  },
  remove: async (id) => {
    await chrome.windows.remove(id);
  },
};

const events: BrowserEvents = {
  onWindowCreated: (cb) => chrome.windows.onCreated.addListener((w) => cb(toWindow(w))),
  onWindowRemoved: (cb) => chrome.windows.onRemoved.addListener(cb),
  onTabCreated: (cb) => chrome.tabs.onCreated.addListener((t) => cb(toTab(t))),
  onTabUpdated: (cb) =>
    chrome.tabs.onUpdated.addListener((id, change, tab) => cb(id, change, toTab(tab))),
  onTabRemoved: (cb) => chrome.tabs.onRemoved.addListener(cb),
  onTabMoved: (cb) => chrome.tabs.onMoved.addListener((id, info) => cb(id, info)),
  onTabAttached: (cb) => chrome.tabs.onAttached.addListener((id, info) => cb(id, info)),
  onTabDetached: (cb) => chrome.tabs.onDetached.addListener((id, info) => cb(id, info)),
  onTabActivated: (cb) => chrome.tabs.onActivated.addListener(cb),
  onTabGroupChanged: (cb) => {
    const forward = (g: chrome.tabGroups.TabGroup) => cb({ id: g.id, windowId: g.windowId });
    chrome.tabGroups.onCreated.addListener(forward);
    chrome.tabGroups.onUpdated.addListener(forward);
    chrome.tabGroups.onRemoved.addListener(forward);
    chrome.tabGroups.onMoved.addListener(forward);
  },
  onWindowFocusChanged: (cb) => chrome.windows.onFocusChanged.addListener(cb),
  onLocalStorageChanged: (cb) =>
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') cb(Object.keys(changes));
    }),
  onStartup: (cb) => chrome.runtime.onStartup.addListener(cb),
  onAlarm: (cb) => chrome.alarms.onAlarm.addListener((alarm) => cb(alarm.name)),
  onContextMenuClicked: (cb) =>
    chrome.contextMenus.onClicked.addListener((info, tab) =>
      cb({ menuItemId: String(info.menuItemId) }, tab ? toTab(tab) : undefined),
    ),
};

const identity: IdentityPort = {
  get redirectUrl() {
    return chrome.identity.getRedirectURL();
  },
  launchWebAuthFlow: async (url, interactive) => {
    const result = await chrome.identity.launchWebAuthFlow({ url, interactive });
    if (!result) throw new Error('Authorization was cancelled');
    return result;
  },
};

const alarms: AlarmsPort = {
  create: (name, periodInMinutes) => chrome.alarms.create(name, { periodInMinutes }),
  clear: async (name) => {
    await chrome.alarms.clear(name);
  },
};

export function createChromePorts(): BrowserPorts {
  return {
    local: storageArea(chrome.storage.local),
    session: storageArea(chrome.storage.session),
    tabs,
    windows,
    tabGroups,
    contextMenus,
    identity,
    alarms,
    fetch: (input, init) => fetch(input, init),
    events,
    launcherUrl: chrome.runtime.getURL('/launcher.html'),
    extensionOrigin: chrome.runtime.getURL('/'),
  };
}
/* c8 ignore stop */
