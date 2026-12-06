import type {
  BrowserEvents,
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
};

export function createChromePorts(): BrowserPorts {
  return {
    local: storageArea(chrome.storage.local),
    session: storageArea(chrome.storage.session),
    tabs,
    windows,
    events,
    launcherUrl: chrome.runtime.getURL('/launcher.html'),
    extensionOrigin: chrome.runtime.getURL('/'),
  };
}
/* c8 ignore stop */
