const TRIGGER_PATH = 'workspace-hub.html';
const ensuringWindows = new Set();

async function setLastTab(windowId, tabId) {
  const { lastTabMap = {} } = await chrome.storage.session.get(['lastTabMap']);
  lastTabMap[windowId] = tabId;
  await chrome.storage.session.set({ lastTabMap });
}

async function ensureHubTab(windowId) {
  if (!windowId || windowId === chrome.windows.WINDOW_ID_NONE) return;
  if (ensuringWindows.has(windowId)) return;
  ensuringWindows.add(windowId);

  try {
    const win = await chrome.windows.get(windowId, { populate: true });
    if (win.type !== 'normal') return;
    const hubUrl = chrome.runtime.getURL(TRIGGER_PATH);

    const hubTabs = win.tabs.filter(t =>
      (t.url && (t.url === hubUrl || t.url.endsWith('trigger.html'))) ||
      (t.pendingUrl && (t.pendingUrl === hubUrl || t.pendingUrl.endsWith('trigger.html')))
    );

    if (hubTabs.length === 0) {
      const currentActive = win.tabs.find(t => t.active);
      if (currentActive) await setLastTab(windowId, currentActive.id);

      await chrome.tabs.create({
        windowId,
        url: hubUrl,
        index: 0,
        pinned: true,
        active: false
      });
    } else {
      const primary = hubTabs[0];
      for (let i = 1; i < hubTabs.length; i++) {
        await chrome.tabs.remove(hubTabs[i].id).catch(() => {});
      }
      if (primary.url && primary.url !== hubUrl && !primary.pendingUrl) {
        await chrome.tabs.update(primary.id, { url: hubUrl, pinned: true });
      } else {
        if (!primary.pinned) await chrome.tabs.update(primary.id, { pinned: true });
        if (primary.index !== 0) await chrome.tabs.move(primary.id, { index: 0 });
      }
    }
  } catch (e) {
  } finally {
    setTimeout(() => ensuringWindows.delete(windowId), 250);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(['workspaces', 'activeWindows']);
  if (!data.workspaces) {
    await chrome.storage.local.set({
      workspaces: {
        ws_1: { id: 'ws_1', name: 'Development (SW)', color: '#0078D4', tabs: [{ url: 'https://console.cloud.google.com', title: 'Google Cloud' }, { url: 'https://github.com', title: 'GitHub' }] },
        ws_2: { id: 'ws_2', name: 'Home automation & Network', color: '#107C10', tabs: [{ url: 'https://www.home-assistant.io', title: 'Home Assistant' }] },
        ws_3: { id: 'ws_3', name: 'Routes & Travel', color: '#D83B01', tabs: [{ url: 'https://kurviger.de', title: 'Kurviger' }] }
      },
      activeWindows: {}
    });
  }
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'], populate: true });
  const hubUrl = chrome.runtime.getURL(TRIGGER_PATH);
  for (const w of wins) {
    const activeNormal = w.tabs.find(t => t.active && t.url !== hubUrl) || w.tabs.find(t => t.url !== hubUrl);
    if (activeNormal) await setLastTab(w.id, activeNormal.id);
    await ensureHubTab(w.id);
  }
});

chrome.windows.onCreated.addListener((win) => {
  if (win.type === 'normal') ensureHubTab(win.id);
});

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    const hubUrl = chrome.runtime.getURL(TRIGGER_PATH);
    if (tab.url && tab.url !== hubUrl) {
      await setLastTab(windowId, tabId);
    }
  } catch (e) {}
});

async function syncWindowTabs(windowId) {
  if (!windowId || windowId === chrome.windows.WINDOW_ID_NONE) return;
  const { workspaces = {}, activeWindows = {} } = await chrome.storage.local.get(['workspaces', 'activeWindows']);
  const wsId = activeWindows[windowId];
  if (!wsId || !workspaces[wsId]) return;

  try {
    const hubUrl = chrome.runtime.getURL(TRIGGER_PATH);
    const tabs = await chrome.tabs.query({ windowId });
    const validTabs = tabs
      .filter(t => t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('edge://') && !t.url.startsWith('brave://') && t.url !== hubUrl)
      .map(t => ({ url: t.url, title: t.title || t.url }));

    if (validTabs.length > 0) {
      workspaces[wsId].tabs = validTabs;
      await chrome.storage.local.set({ workspaces });
    }
  } catch (e) {}
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.title) syncWindowTabs(tab.windowId);
});
chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  if (!removeInfo.isWindowClosing) {
    syncWindowTabs(removeInfo.windowId);
    ensureHubTab(removeInfo.windowId);
  }
});
chrome.tabs.onMoved.addListener((tabId, moveInfo) => syncWindowTabs(moveInfo.windowId));
chrome.tabs.onAttached.addListener((tabId, attachInfo) => syncWindowTabs(attachInfo.newWindowId));

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { activeWindows = {} } = await chrome.storage.local.get(['activeWindows']);
  if (activeWindows[windowId]) {
    delete activeWindows[windowId];
    await chrome.storage.local.set({ activeWindows });
  }
});