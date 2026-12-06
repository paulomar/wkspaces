const PRESET_COLORS = [
  '#0078D4', '#107C10', '#881798', '#D83B01', '#008272', '#E3008C',
  '#4F6BED', '#CA5010', '#038387', '#8764B8', '#C239B3', '#5C6BC0'
];
const isHubPage = window.location.pathname.endsWith('workspace-hub.html');

let targetWindowId = null;
let previousTab = null;
let menuTargetWsId = null;
let editingWsId = null;

const contextMenu = document.getElementById('wsContextMenu');
const colorPanel = document.getElementById('colorPanel');
const colorSwatches = document.getElementById('colorSwatches');
const customColorInput = document.getElementById('customColorInput');

function closeContextMenu() {
  contextMenu.classList.remove('visible');
  colorPanel.classList.remove('visible');
  menuTargetWsId = null;
  document.querySelectorAll('.ws-item.menu-open').forEach(el => el.classList.remove('menu-open'));
}

async function openContextMenu(buttonEl, ws) {
  const wasSame = menuTargetWsId === ws.id;
  closeContextMenu();
  if (wasSame) return;

  menuTargetWsId = ws.id;
  const row = buttonEl.closest('.ws-item');
  if (row) row.classList.add('menu-open');

  colorSwatches.innerHTML = '';
  PRESET_COLORS.forEach(hex => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = `swatch ${ws.color.toLowerCase() === hex.toLowerCase() ? 'selected' : ''}`;
    sw.style.background = hex;
    sw.title = hex;
    sw.addEventListener('click', async (e) => {
      e.stopPropagation();
      await updateWorkspaceColor(ws.id, hex);
    });
    colorSwatches.appendChild(sw);
  });
  customColorInput.value = ws.color.startsWith('#') ? ws.color : '#0078D4';

  const rect = buttonEl.getBoundingClientRect();
  contextMenu.classList.add('visible');

  const menuRect = contextMenu.getBoundingClientRect();
  let left = rect.right - menuRect.width;
  if (left < 8) left = rect.left;
  if (left + menuRect.width > window.innerWidth - 8) {
    left = window.innerWidth - menuRect.width - 8;
  }

  let top = rect.bottom + 4;
  if (top + menuRect.height > window.innerHeight - 8) {
    top = Math.max(8, rect.top - menuRect.height - 4);
  }

  contextMenu.style.left = `${left}px`;
  contextMenu.style.top = `${top}px`;
}

async function updateWorkspaceColor(wsId, newColor) {
  const { workspaces = {} } = await chrome.storage.local.get(['workspaces']);
  if (!workspaces[wsId]) return;
  workspaces[wsId].color = newColor;
  await chrome.storage.local.set({ workspaces });
  closeContextMenu();
  renderList(document.getElementById('searchInput').value);
}

async function renameWorkspace(wsId, newName) {
  const trimmed = newName.trim();
  editingWsId = null;
  if (trimmed) {
    const { workspaces = {} } = await chrome.storage.local.get(['workspaces']);
    if (workspaces[wsId]) {
      workspaces[wsId].name = trimmed;
      await chrome.storage.local.set({ workspaces });
    }
  }
  renderList(document.getElementById('searchInput').value);
}

async function deleteWorkspace(wsId) {
  const { workspaces = {}, activeWindows = {} } = await chrome.storage.local.get(['workspaces', 'activeWindows']);
  if (!workspaces[wsId]) return;

  delete workspaces[wsId];
  for (const winId of Object.keys(activeWindows)) {
    if (activeWindows[winId] === wsId) {
      delete activeWindows[winId];
    }
  }
  await chrome.storage.local.set({ workspaces, activeWindows });
  closeContextMenu();
  renderList(document.getElementById('searchInput').value);
}

document.getElementById('optRename').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!menuTargetWsId) return;
  editingWsId = menuTargetWsId;
  closeContextMenu();
  renderList(document.getElementById('searchInput').value);
});

document.getElementById('optColor').addEventListener('click', (e) => {
  e.stopPropagation();
  colorPanel.classList.toggle('visible');
});

customColorInput.addEventListener('input', async (e) => {
  e.stopPropagation();
  if (!menuTargetWsId) return;
  const { workspaces = {} } = await chrome.storage.local.get(['workspaces']);
  if (workspaces[menuTargetWsId]) {
    workspaces[menuTargetWsId].color = e.target.value;
    await chrome.storage.local.set({ workspaces });
    renderList(document.getElementById('searchInput').value);
  }
});

customColorInput.addEventListener('change', () => {
  closeContextMenu();
});

document.getElementById('optDelete').addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!menuTargetWsId) return;
  await deleteWorkspace(menuTargetWsId);
});

document.addEventListener('click', (e) => {
  if (!contextMenu.contains(e.target) && !e.target.closest('.btn-more')) {
    closeContextMenu();
  }
});

async function returnToPreviousTab() {
  if (!isHubPage) {
    window.close();
    return;
  }
  if (previousTab) {
    await chrome.tabs.update(previousTab.id, { active: true }).catch(() => {});
  } else {
    const hubUrl = chrome.runtime.getURL('workspace-hub.html');
    const tabs = await chrome.tabs.query({ windowId: targetWindowId });
    const other = tabs.find(t => t.url !== hubUrl);
    if (other) {
      await chrome.tabs.update(other.id, { active: true });
    } else {
      await chrome.tabs.create({ windowId: targetWindowId, active: true });
    }
  }
}

async function init() {
  const win = await chrome.windows.getCurrent();
  targetWindowId = win.id;
  const hubUrl = chrome.runtime.getURL('workspace-hub.html');

  if (isHubPage) {
    const { lastTabMap = {} } = await chrome.storage.session.get(['lastTabMap']);
    const allTabs = await chrome.tabs.query({ windowId: targetWindowId });
    const prevId = lastTabMap[targetWindowId];
    previousTab = allTabs.find(t => t.id === prevId && t.url !== hubUrl)
               || allTabs.find(t => t.url !== hubUrl)
               || null;
  } else {
    const [tab] = await chrome.tabs.query({ active: true, windowId: targetWindowId });
    previousTab = tab && tab.url !== hubUrl ? tab : null;
  }

  renderList();
}

function getWorkspaceSvg(color) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="12" height="16" rx="2.5"/>
    <path d="M15 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2"/>
    <path d="M19 8h1.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H19"/>
  </svg>`;
}

async function renderList(filter = '') {
  const { workspaces = {}, activeWindows = {} } = await chrome.storage.local.get(['workspaces', 'activeWindows']);
  const listEl = document.getElementById('wsList');
  listEl.innerHTML = '';

  const allWindows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const validWinIds = new Set(allWindows.map(w => String(w.id)));
  let cleaned = false;
  for (const winId of Object.keys(activeWindows)) {
    if (!validWinIds.has(winId)) {
      delete activeWindows[winId];
      cleaned = true;
    }
  }
  if (cleaned) await chrome.storage.local.set({ activeWindows });

  const currentWsId = activeWindows[targetWindowId];
  const entries = Object.values(workspaces).filter(ws =>
    ws.name.toLowerCase().includes(filter.toLowerCase())
  );

  entries.forEach(ws => {
    const openWinId = Object.keys(activeWindows).find(winId => activeWindows[winId] === ws.id);
    const isCurrent = ws.id === currentWsId;
    const isEditing = ws.id === editingWsId;

    const item = document.createElement('div');
    item.className = `ws-item ${isCurrent ? 'current' : ''} ${menuTargetWsId === ws.id ? 'menu-open' : ''}`;

    const rightIndicator = isCurrent
      ? `<span class="check-current" title="Current workspace"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg></span>`
      : (openWinId ? '<span class="pill-open">Open</span>' : '');

    item.innerHTML = `
      <div class="ws-left">
        <div class="ws-icon" style="background:${ws.color}20">${getWorkspaceSvg(ws.color)}</div>
        <div class="ws-info">
          ${isEditing
            ? `<input type="text" class="rename-input" value="${ws.name.replace(/"/g, '&quot;')}" />`
            : `<span class="ws-name">${ws.name}</span>`}
          <span class="ws-meta">${ws.tabs.length} tabs</span>
        </div>
      </div>
      <div class="ws-actions">
        ${rightIndicator}
        <button class="btn-more" title="More options">•••</button>
      </div>
    `;

    if (isEditing) {
      const renameInput = item.querySelector('.rename-input');
      setTimeout(() => {
        renameInput.focus();
        renameInput.select();
      }, 10);

      renameInput.addEventListener('click', (e) => e.stopPropagation());
      renameInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') renameWorkspace(ws.id, renameInput.value);
        if (e.key === 'Escape') {
          editingWsId = null;
          renderList(document.getElementById('searchInput').value);
        }
      });
      renameInput.addEventListener('blur', () => renameWorkspace(ws.id, renameInput.value));
    }

    const moreBtn = item.querySelector('.btn-more');
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openContextMenu(moreBtn, ws);
    });

    item.addEventListener('click', async (e) => {
      if (isEditing || e.target.closest('.btn-more')) return;
      if (contextMenu.classList.contains('visible')) {
        closeContextMenu();
        return;
      }

      if (openWinId) {
        if (isHubPage) await returnToPreviousTab();
        await chrome.windows.update(Number(openWinId), { focused: true });
        if (!isHubPage) window.close();
      } else {
        if (isHubPage) await returnToPreviousTab();
        const urls = ws.tabs.length > 0 ? ws.tabs.map(t => t.url) : ['chrome://newtab'];
        const newWin = await chrome.windows.create({ url: urls, focused: true });
        activeWindows[newWin.id] = ws.id;
        await chrome.storage.local.set({ activeWindows });
        if (!isHubPage) window.close();
      }
    });

    listEl.appendChild(item);
  });
}

document.getElementById('searchInput').addEventListener('input', (e) => renderList(e.target.value));

document.getElementById('toggleNew').addEventListener('click', () => {
  closeContextMenu();
  const form = document.getElementById('newForm');
  form.classList.toggle('visible');
  document.getElementById('newName').focus();
});

document.getElementById('createBtn').addEventListener('click', async () => {
  const name = document.getElementById('newName').value.trim();
  if (!name || !targetWindowId) return;

  const { workspaces = {}, activeWindows = {} } = await chrome.storage.local.get(['workspaces', 'activeWindows']);
  const hubUrl = chrome.runtime.getURL('workspace-hub.html');
  const tabs = await chrome.tabs.query({ windowId: targetWindowId });
  const validTabs = tabs
    .filter(t => t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('edge://') && !t.url.startsWith('brave://') && t.url !== hubUrl)
    .map(t => ({ url: t.url, title: t.title || t.url }));

  const id = 'ws_' + Date.now();
  const color = PRESET_COLORS[Object.keys(workspaces).length % PRESET_COLORS.length];

  workspaces[id] = { id, name, color, tabs: validTabs };
  activeWindows[targetWindowId] = id;

  await chrome.storage.local.set({ workspaces, activeWindows });
  document.getElementById('newName').value = '';
  document.getElementById('newForm').classList.remove('visible');
  renderList();
});

if (isHubPage) {
  document.getElementById('closeHub').addEventListener('click', returnToPreviousTab);
  document.getElementById('backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'backdrop') {
      if (contextMenu.classList.contains('visible')) {
        closeContextMenu();
      } else {
        returnToPreviousTab();
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (editingWsId) return;
      if (contextMenu.classList.contains('visible')) {
        closeContextMenu();
      } else {
        returnToPreviousTab();
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) init();
  });
}

init();