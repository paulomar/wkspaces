# OpenWorkspaces — Product Specification & Evolution

**Product Name:** OpenWorkspaces  
**Current Release:** v0.4.3 (`OpenWorkspaces Launch Panel POC`)  
**Target Platforms:** Chromium-based Browsers (Brave, Google Chrome, Microsoft Edge)

---

## 1. Product Vision & Problem Statement

Modern knowledge workers frequently juggle dozens of browser tabs across unrelated contexts (software architecture, personal research, home automation, travel planning). Existing solutions force an uncomfortable trade-off:

* **Microsoft Edge Workspaces:** Offers a clean, native **1-window-per-workspace** model and a lightweight top-left dropdown menu, but is locked exclusively to Microsoft Edge and lacks a workspace filter bar when managing many workspaces.
* **Workona:** Works cross-browser, but relies on a paid freemium tier (>5 spaces) and takes over the entire browser viewport in full-screen mode whenever its left-pinned tab is clicked, breaking visual focus.

**OpenWorkspaces** was conceived to bridge this gap: an open, lightweight, zero-cost Chromium extension that delivers **Edge Workspaces' 1-window-per-workspace isolation and compact top-left launcher**, enhanced with instant search filtering, inline workspace management, and future cloud session synchronization.

---

## 2. Core Product Principles

1. **Window-Isolated Contexts:** Each Workspace maps 1:1 to a dedicated browser window. Switching to an open Workspace focuses its window; opening a closed Workspace restores its saved tabs into a new window.
2. **Non-Intrusive Top-Left Launcher:** Clicking the left-pinned workspace icon opens a compact floating modal (`340px`) anchored to the top-left corner over a dimmed backdrop—never a full-screen dashboard.
3. **Instant Return-to-Work Focus:** Dismissing the launcher (via `Escape`, clicking outside the modal card, or clicking `✕`) immediately returns focus to the user's previous active tab.
4. **Clean, Unambiguous UI:** Avoids ambiguous in-menu tab-move buttons where the source tab context isn't visible, relying instead on the native right-click page context menu (`Move tab to OpenWorkspaces`) and clean `...` workspace management menus.

---

## 3. POC Evolution & Technical Lessons Learned

During validation on Chromium/Brave, iterative prototypes were tested to refine the UX within Manifest V3 constraints:

| Iteration | Approach Tested | Outcome & Findings |
| :--- | :--- | :--- |
| **POC v1** (`workspaces-poc-edge-style`) | Toolbar action popup (`popup.html`) + `Alt+W` shortcut only. | **Partial:** Fast and clean, but lacked the left-side anchor point familiar to Edge Workspaces users. |
| **POC v2 / v3** (`opcao-1-janela-flutuante`) | Left-pinned tab triggering an external OS popup window (`chrome.windows.create({ type: 'popup' })`). | **Rejected:** Chromium blocks or delays OS window creation during tab activation/discard recovery, causing blank screen flashes and off-screen positioning on multi-monitor/scaled setups. |
| **POC v2** (`opcao-2-side-panel`) | Left-pinned tab triggering `chrome.sidePanel.open()`. | **Rejected:** Caused duplicate icons and inconsistent focus behavior across Chromium forks (notably Brave). |
| **POC v4 — v0.4.2** (`OpenWorkspaces Launch Panel POC`) | **Dual-Surface Hybrid:** Left-pinned Launch Panel tab (`workspace-hub.html`) rendering an in-tab top-left modal card + parallel native toolbar popup (`popup.html`). | **Approved Baseline:** Zero screen flashing, instant dismissal back to previous tab, deterministic single pinned tab per window (`ensuringWindows` lock), and `Current` / `Open` pills. |
| **POC v0.4.3** (Current) | Removed ambiguous in-menu `Move tab` button; added Edge-inspired **`...` overflow menu** (`Rename`, `Select color` with 12 presets + custom color picker, and `Delete`). | **Current Build:** Cleaner row layout and full inline workspace customization without leaving the launcher. |

---

## 4. Current Feature Set (v0.4.3)

* **Left-Pinned Launch Panel:** Single pinned tab automatically maintained at `index: 0` in every normal browser window, featuring a custom SVG grid icon and top-left `340px` modal card.
* **Toolbar Action Popup & Shortcut:** Parallel native popup accessible via the extension toolbar icon or keyboard shortcut (`Alt+W` / configurable in `chrome://extensions/shortcuts`).
* **Real-Time Search Filter:** Auto-focused search input to filter workspaces by name immediately upon opening.
* **Workspace Overflow Menu (`...`):** Hovering over any workspace reveals a `...` menu button inspired by Edge Workspaces with:
  * **Rename:** Inline editable input (`Enter` to save, `Esc` to cancel).
  * **Select color:** Expandable palette with 12 preset colors plus a native HTML5 custom color picker (`<input type="color">`).
  * **Delete:** Removes the workspace and unbinds any associated window.
* **1:1 Window Binding & Auto-Save:** Automatically tracks open tabs per bound window (`activeWindows`) and persists URLs/titles in `chrome.storage.local` as tabs are opened, navigated, moved, or closed.
* **Visual Window Status Pills:**
  * **`Current` (Green pill):** Identifies the workspace bound to the currently focused window.
  * **`Open` (Blue pill):** Identifies workspaces currently active in other open browser windows.
* **Right-Click Page Context Menu:** Send the current page to another workspace via **Move tab to OpenWorkspaces** in the page right-click menu.

---

## 5. Product Roadmap (Post-POC)

1. **Session Saving & Cloud Sync (Google Drive / Cloud Storage):**
   * Continuous automatic session backups with point-in-time recovery snapshots.
   * Cross-device synchronization via **Google Drive API** (appDataFolder or dedicated JSON backup file) and/or `chrome.storage.sync`, plus manual JSON export/import.
2. **Tab Groups & Pinned Tab Persistence:**
   * Save and restore native Chromium `TabGroup` names, colors, collapsed states, and pinned tabs within each workspace.
3. **Workspace Inspection & Tab Management:**
   * Expandable drawer or secondary view to inspect, reorder, or remove individual saved tabs inside a closed workspace without opening its window.
4. **Workspace Suspension / Memory Saver:**
   * One-click **"Close & Save Workspace"** action to free RAM while guaranteeing full session preservation.