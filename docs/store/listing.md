# Chrome Web Store listing

Texts to paste in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/). Name and
summary come from the extension itself (`public/_locales`). Images are in [images/](images); regenerate
them with `pnpm store:images`.

## Store listing

- **Category:** Workflow & Planning. **Languages:** English (default), Portuguese (Brazil).
- **Store icon:** `public/icon/128.png`. **Screenshots:** `<language>-1` to `-3`. **Small promo tile:**
  `<language>-tile.png`.
- **Homepage:** `https://paulomar.github.io/wkspaces/`. **Support:**
  `https://github.com/paulomar/wkspaces/issues`.

### Description (English)

> Keep each subject in its own browser window. OpenWorkspaces saves the tabs of every workspace by
> itself, and opens them again whenever you want.
>
> • One window per workspace: switch with one click or with Alt+W
> • Every change is saved automatically, with pinned tabs and tab groups
> • Colors, letters and icons to tell your workspaces apart
> • Reattaches your windows after the browser restarts
> • Optional sync between Chrome, Edge and Brave through your own Google Drive
> • Automatic backups, and export to a file
> • Windows: show each workspace in the taskbar and Alt+Tab (optional, needs a small free app)
>
> Your data stays in your browser and, only if you connect it, in your own Google Drive. No account,
> ads or tracking. Free and open source.

### Description (Portuguese, Brazil)

> Mantenha cada assunto em uma janela do navegador. O OpenWorkspaces salva sozinho as abas de cada
> espaço de trabalho e as abre de novo quando você quiser.
>
> • Uma janela por espaço de trabalho: troque com um clique ou com Alt+W
> • Cada mudança é salva automaticamente, com abas fixadas e grupos de abas
> • Cores, letras e ícones para diferenciar os espaços de trabalho
> • Reconecta as janelas depois que o navegador reinicia
> • Sincronização opcional entre Chrome, Edge e Brave pelo seu próprio Google Drive
> • Cópias de segurança automáticas e exportação para um arquivo
> • Windows: mostre cada espaço de trabalho na barra de tarefas e no Alt+Tab (opcional, precisa de um
> pequeno aplicativo gratuito)
>
> Seus dados ficam no seu navegador e, só se você conectar, no seu próprio Google Drive. Sem conta,
> anúncios ou rastreamento. Gratuito e de código aberto.

## Privacy practices

**Single purpose:** Organize browser windows into workspaces: save the tabs of each window, restore
them later and, optionally, sync them through the user's own Google Drive.

| Permission                   | Justification                                                                                                                                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tabs`                       | A workspace is a saved list of tabs. The extension reads the address and title of the tabs in workspace windows to save them and to reopen them. Page content is never read.                                                                                                                     |
| `tabGroups`                  | Saves and restores the title, color and collapsed state of the tab groups in a workspace.                                                                                                                                                                                                        |
| `storage`                    | Keeps workspaces, settings and backups in the browser.                                                                                                                                                                                                                                           |
| `contextMenus`               | Adds "Move tab to workspace" to the page's context menu.                                                                                                                                                                                                                                         |
| `identity`                   | Opens Google's sign-in page when the user clicks "Connect Google Drive".                                                                                                                                                                                                                         |
| `alarms`                     | Checks Google Drive periodically for changes made in another browser, only while connected.                                                                                                                                                                                                      |
| `www.googleapis.com`         | Reads and writes the sync file in the user's Google Drive (scope `drive.file`: only files created by the extension), only while connected.                                                                                                                                                       |
| `nativeMessaging` (optional) | Requested only when the user chooses "Connect" under "Workspaces in the Windows taskbar". Sends window titles, positions and workspace names to the optional open source companion app on the same computer, which shows the workspace in the Windows taskbar. Everything else works without it. |

**Remote code:** No.

**Data usage:** mark **Personally identifiable information** (name and email address of the connected
Google account, shown in the settings), **Authentication information** (temporary Google access token)
and **Web history** (addresses and titles of saved tabs). Certify the three statements: data is not sold,
not used for unrelated purposes, and not used for credit decisions.

**Privacy policy:** `https://paulomar.github.io/wkspaces/privacy/`

## Distribution

Visibility **Unlisted**, all regions, free.

## Notes for the reviewer

> No account is needed: all features except sync work offline. To try it, click the toolbar button,
> then "New", and give the workspace a name.
>
> On Windows, the settings page offers an optional companion app. The extension never downloads or installs
> it: the user does, from https://github.com/paulomar/wkspaces/releases. Its source is in `companion/`.
