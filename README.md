# OpenWorkspaces

Edge-style workspaces for any Chromium browser (Chrome, Edge, Brave): each workspace is a
window with its own tabs, saved automatically, restorable at any time and synced between your
browsers through your own Google Drive.

- Product overview and decisions: [docs/PRODUCT.md](docs/PRODUCT.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Google Drive setup: [docs/SETUP.md](docs/SETUP.md)
- Changes: [CHANGELOG.md](CHANGELOG.md) - planning in [`openspec/`](openspec)

## Install

1. Download `openworkspaces-<version>.zip` from the
   [latest release](https://github.com/paulomar/wkspaces/releases/latest) and extract it to a
   folder you keep (or build it: `pnpm install && pnpm build` -> `.output/chrome-mv3`).
2. Open `chrome://extensions` (`edge://extensions`, `brave://extensions`), enable
   **Developer mode**, click **Load unpacked** and select the folder.

The extension ID is always `bblpicoebkcelbigkaebbggeonbpogan`. To update, replace the folder's
contents and click the reload button on the extensions page; your data stays.

A Chrome Web Store item, which updates by itself in Chrome, Edge and Brave, is being prepared. To
move a browser to it, follow [docs/store/MIGRATE.md](docs/store/MIGRATE.md).

## Use

- **Launcher:** the pinned tab at the left of every window, or the toolbar button (`Alt+W`).
  Type to filter (case and accents are ignored: "musica" finds "Música"), arrow keys + Enter
  to open. `Current` marks this window's workspace, `Open`
  one that is open in another window.
- **Create:** "New", then a name. In an empty window the window simply becomes the workspace.
  If the window has tabs you are asked "Import N tabs from this window?": **Import** keeps them
  (with pinned tabs and tab groups) in this window; **No, new window** starts the workspace empty
  in a new window. From then on, every change in the workspace's window is saved automatically.
- **Switch:** click a workspace: an open one is focused, a closed one opens in a new window.
- **Manage** (button next to Import): reorder workspaces by dragging or with the arrows
  (Alt+↑/↓), keep the list sorted by name (A–Z / Z–A, this browser only), rename and recolor
  inline, and delete several at once with **Select** (a backup is taken first, see Settings ->
  Backups). The
  manual order syncs to your other browsers.
- **Icons:** in Manage, the icon button next to a workspace picks how it looks: the app icon in
  its color, the app icon with a letter or number, or a replacement icon (letter, number or
  symbol). The pinned tab of each window shows its workspace's icon, and hovering it shows the
  name. Icons sync to your other browsers. Keep every browser on the same version: Settings ->
  Sync warns when an older one (also one running in the background) is syncing.
- **Row menu** (`•••`): rename, color, edit tabs (remove, reorder or open single tabs of
  a closed workspace), close & save, delete. Right-click a page -> "Move tab to workspace".
- **Restart:** after the browser restores its windows, they are attached to their workspaces
  again.
- **Import from Edge:** open each Edge workspace in its own window (Edge's Workspaces menu ->
  open in new window), then in that window click "New", type a name and answer **Import**.
  "Import" in the launcher opens these steps. It works the same for any window in any browser.
- **Settings** (right-click the toolbar icon -> Options): launcher tab on/off, sync, backups,
  export/import (JSON).

## Workspaces in the Windows taskbar

Windows of different workspaces look alike in the taskbar preview and Alt+Tab. With the optional
OpenWorkspaces Companion app, each window shows `<workspace> · <page title>` and the workspace's icon.
Open the extension's settings, section **Workspaces in the Windows taskbar**:

1. **Download Companion** and open the file. The setup explains what it changes and installs for your
   Windows user, without administrator rights. It is not signed yet, so Windows may show "Windows
   protected your PC": choose **More info**, then **Run anyway**.
2. **Connect**, and allow the browser's question. The page opens again by itself and shows "Connected".
   Other browsers only need this step.

A blue icon near the Windows clock shows that the app is running (Windows may hide it behind the arrow).
Click it for the connected browsers and the settings; it is grey while no browser is connected or while
the app is turned off. Right-click it to **turn off** the names and icons in all browsers, to turn them on
again, or to **quit** the app; after that it only runs again when you open it from the Start menu.

Windows with the same page in the same place can stay without a name until you click them once; the status
tells how many. The
name becomes part of the window title, so other programs and screen sharing can show it. To remove
the app: Windows Settings -> Apps. See also the [code signing policy](docs/CODE_SIGNING.md) and
[companion/](companion/README.md).

## Sync with Google Drive

After the one-time setup in [docs/SETUP.md](docs/SETUP.md), click **Connect Google Drive** in
the settings of each browser. Your workspaces are stored in the `OpenWorkspaces` folder of your
Drive (the extension can only see files it created). Changes reach your other browsers within
about 30 seconds, or right away when you switch windows. By default, changes to a workspace that
is open elsewhere update its window directly; turn that off to see "Update available" and apply
when you choose. A backup is taken before sync changes your workspaces (at most hourly), and
backups can be restored from settings. Backups stay in this browser's extension storage on this
device only: they are not in Google Drive or in a folder, are not synced, and are deleted with
the extension. Settings shows the space they use; use Export for a copy in a file. The settings
page also shows the installed version.

## Privacy

Your data stays in your browser and, only if you connect it, in your own Google Drive:
[privacy policy](https://paulomar.github.io/wkspaces/privacy/).

## Development

| Command                        | Purpose                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:edge`   | Dev build with reload                                                                   |
| `pnpm lint` / `pnpm typecheck` | Static checks                                                                           |
| `pnpm test` / `pnpm coverage`  | Unit, integration and component tests (coverage gate 85%)                               |
| `pnpm e2e`                     | Build + Playwright E2E (`OW_BROWSER=chromium\|msedge\|brave`, `OW_HEADLESS=0` to watch) |
| `pnpm check`                   | Everything above                                                                        |
| `pnpm e2e:companion`           | Windows companion app with a real browser (see [companion/](companion/README.md))       |
| `pnpm release:zip`             | Build `openworkspaces-<version>.zip` (see [docs/RELEASE.md](docs/RELEASE.md))           |
| `pnpm release:store`           | Build the Chrome Web Store package (see [docs/store/SETUP.md](docs/store/SETUP.md))     |
| `pnpm store:images`            | Regenerate the store screenshots                                                        |

## License

MIT - see [LICENSE](LICENSE).
