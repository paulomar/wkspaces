# OpenWorkspaces — Technical Architecture Specification

**Project Name:** OpenWorkspaces  
**Current Build:** `v0.4.3` (`OpenWorkspaces Launch Panel POC`)  
**Target Platform:** Chromium-based Browsers (Brave, Google Chrome, Microsoft Edge)  
**Extension Standard:** Manifest V3 (MV3)

---

## 1. Architectural Overview

**OpenWorkspaces** implements a **Dual-Surface Hybrid Architecture** on Manifest V3 to provide a top-left workspace launcher without triggering Chromium's tab-activation focus blocks or `chrome.action.openPopup()` user-gesture restrictions:

1. **Left-Pinned Launch Panel (`workspace-hub.html`):** A single pinned tab anchored at `index: 0` of every normal browser window. When activated, it renders a lightweight, top-left-anchored modal card (`340px` width) over a translucent backdrop (`rgba(0, 0, 0, 0.35)` + `backdrop-filter: blur(2px)`).
2. **Native Toolbar Action Popup (`popup.html`):** A standard MV3 action popup (`330px` width) accessible via the toolbar icon or keyboard shortcut (`Alt+W`), sharing the exact same UI controller (`app.js`).

---

## 2. System Diagram

```text
+-------------------------------------------------------------------+
|                        Browser Window (windowId)                  |
|  [Pinned Hub Tab (idx 0)] | [Tab 1] | [Tab 2] | ... | [Ext Icon]  |
+-------------|---------------------------------------------|-------+
              | (onActivated)                               | (click / Alt+W)
              v                                             v
+---------------------------+                 +---------------------+
|    workspace-hub.html     |                 |     popup.html      |
| (Top-Left Modal Overlay)  |                 |  (Native MV3 Popup) |
+-------------|-------------+                 +----------|----------+
              |                                            |
              +---------------------+----------------------+
                                    | (Shared Controller: app.js)
                                    v
+-------------------------------------------------------------------+
|               Background Service Worker (background.js)           |
|  - Window <-> Workspace State Machine (activeWindows)             |
|  - Concurrency-Locked Pinned Tab Manager (ensuringWindows Set)    |
|  - Real-Time Tab Event Listeners (onUpdated/onRemoved/onMoved)    |
|  - Context Menu Builder ("Move tab to OpenWorkspaces")            |
+-----------------------------------|-------------------------------+
                                    |
                    +---------------+---------------+
                    v                               v
      +---------------------------+   +---------------------------+
      |   chrome.storage.local    |   |  chrome.storage.session   |
      | (Persistent Workspaces &  |   |  (Ephemeral Last-Active   |
      |   activeWindows Mapping)  |   |   Tab IDs per Window)     |
      +---------------------------+   +---------------------------+
```

---

## 3. Component Breakdown

### 3.1 `manifest.json`
* **Manifest Version:** `3`
* **Permissions:**
  * `tabs`: Query, create, move, update, and remove tabs across windows.
  * `tabGroups`: Reserved for serializing/restoring native Chromium tab groups.
  * `storage`: Access both `chrome.storage.local` (persistent state) and `chrome.storage.session` (ephemeral navigation state).
  * `contextMenus`: Register right-click page context menu items (`contexts: ['page']`).
* **Commands:** Declares `_execute_action` mapped to `Alt+W` (customizable at `chrome://extensions/shortcuts`).

### 3.2 Background Service Worker (`background.js`)
* **Concurrency-Locked Pinned Hub Management (`ensurePinnedHubTab`):**
  * Uses an in-memory `ensuringWindows = new Set()` mutex lock per `windowId` to prevent race conditions between `chrome.windows.onCreated` and window initialization.
  * Inspects both `tab.url` and `tab.pendingUrl` to accurately detect existing hub tabs even before initial navigation completes.
  * Guarantees exactly **one** pinned `workspace-hub.html` tab at `index: 0` per normal browser window (`win.type === 'normal'`), automatically removing any stale duplicates.
* **1:1 Window-to-Workspace State Machine:**
  * Maintains `activeWindows` (`{ [windowId]: workspaceId }`) in `chrome.storage.local`.
  * When a window closes (`chrome.windows.onRemoved`), its `windowId` entry is purged from `activeWindows` while preserving the workspace's saved tab list.
* **Automatic Session Synchronization (`syncWindowTabs`):**
  * Hooks into `chrome.tabs.onUpdated`, `onRemoved`, `onMoved`, and `onAttached`.
  * Filters out internal browser schemes (`chrome://`, `edge://`, `brave://`, `about:`) and `HUB_URL` via `isSyncableUrl()`, writing clean `{ url, title }` arrays to `chrome.storage.local`.
* **Previous-Tab Focus Tracking (`chrome.storage.session`):**
  * Listens to `chrome.tabs.onActivated` and records the last active non-hub `tabId` per `windowId` in `lastActiveTabs`.
* **Page Context Menu (`moveTabToWorkspace`):**
  * Registers **Move tab to OpenWorkspaces** on `contexts: ['page']`. Moving to an open workspace relocates the live tab via `chrome.tabs.move`; moving to a closed workspace appends `{ url, title }` to storage and closes the source tab.

### 3.3 Dual-Surface Views (`workspace-hub.html` & `popup.html`)
* **`workspace-hub.html` (`data-mode="hub"`):**
  * Embeds an inline SVG data-URI favicon representing a 2×2 workspace grid.
  * Positions `.modal-card` (`340px` wide) at `top: 12px; left: 12px` with light/dark theme adaptation via `prefers-color-scheme`.
* **`popup.html` (`data-mode="popup"`):**
  * Renders a `330px` toolbar popup sharing the same Fluent-inspired CSS tokens, status pills, and floating `...` overflow menu (`#wsContextMenu`).

### 3.4 Shared UI Controller (`app.js`)
* **Overflow Options Menu (`...`):**
  * Reveals a hover-activated `...` trigger button on each workspace row that anchors `#wsContextMenu` within viewport bounds.
  * **Rename (`renameWorkspace`):** Swaps the workspace title span for an inline `<input class="rename-input">` supporting `Enter` commit, `Escape` cancel, and `blur` auto-save.
  * **Select Color (`updateWorkspaceColor`):** Toggles an inline `#colorPanel` containing 12 preset color swatches (`PRESET_COLORS`) and a native `<input type="color">` custom picker that updates the workspace badge and storage in real time.
  * **Delete (`deleteWorkspace`):** Deletes the workspace entry from `workspaces` and unbinds any matching `windowId` from `activeWindows`.
* **Deterministic Window Creation:**
  * Calls `chrome.windows.create({ url: urls, focused: true })` with **only** the workspace's saved URLs—delegating pinned hub tab injection exclusively to `background.js` (`windows.onCreated`).
* **Window Status Badges:**
  * Renders a green **`Current`** pill (`badge-pill current`) when `ws.id === activeWindows[currentWindowId]`.
  * Renders a blue **`Open`** pill (`badge-pill open`) when `ws.id` is bound to a different open `windowId`.
* **Seamless Dismissal (`dismissPanel`):**
  * Triggered by clicking the backdrop (`e.target === document.body`), clicking `✕`, pressing `Escape` (when the `...` menu is closed), or selecting a workspace; restores focus to `lastActiveTabs[currentWindowId]`.

---

## 4. Storage Data Contracts

### `chrome.storage.local`
```json
{
  "workspaces": {
    "ws_1732280000000": {
      "id": "ws_1732280000000",
      "name": "Architecture & Cloud",
      "color": "#0078D4",
      "tabs": [
        {
          "url": "https://console.cloud.google.com",
          "title": "Google Cloud Console"
        }
      ]
    }
  },
  "activeWindows": {
    "142857": "ws_1732280000000"
  }
}
```

### `chrome.storage.session`
```json
{
  "lastActiveTabs": {
    "142857": 982
  }
}
```

---

## 5. Planned Cloud Sync Architecture (Roadmap)

To support **Session Saving & Cloud Sync** (e.g., via Google Drive) without compromising local-first speed:
1. **Storage Abstraction Layer (`StorageProvider`):** Decouple `chrome.storage.local` reads/writes behind an adapter interface supporting debounced sync pushes (`chrome.alarms` / idle sync) and conflict resolution via `updatedAt` timestamps.
2. **Google Drive Provider (`chrome.identity.getAuthToken`):** Authenticate with `https://www.googleapis.com/auth/drive.appdata` to store a hidden, app-scoped `openworkspaces-state.json` file in the user's Google Drive without cluttering visible folders.