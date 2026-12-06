# OpenWorkspaces - Architecture

Manifest V3 extension built with WXT, TypeScript (strict) and Svelte 5.

## Layers

```
src/
  domain/      pure model + operations (no browser APIs)
  storage/     schema, migrations, Repository (single writer), Mutex
  ports/       BrowserPorts interfaces + chrome adapter
  background/  service-worker services: WindowBinder, LauncherTabManager, router, view
  shared/      message contracts, i18n, clock/id generators
  ui/          Svelte components (Launcher, LauncherTab, Settings) + UiApi client
  entrypoints/ WXT entrypoints: background, launcher (unlisted page), popup, options
```

```
 launcher tab / popup / options (Svelte)
        |  runtime.sendMessage(CommandMessage)      ^ storage.onChanged -> refresh view
        v                                           |
 +--------------------------- service worker ---------------------------+
 |  router (typed commands)                                              |
 |    |-- WindowBinder ------ open/focus, bind, debounced tab capture    |
 |    |-- LauncherTabManager - pinned launcher tab invariant, dismiss    |
 |    '-- Repository -------- FIFO mutex: read -> pure op -> write diff  |
 +----------------------------------|------------------------------------+
                                    v
        chrome.storage.local (ow.meta, ow.workspaces, ow.device)
        chrome.storage.session (ow.tabIdMap, ow.lastActiveTab)
```

## Key rules

- **Single writer:** only the service worker writes storage; every mutation goes through
  `Repository.mutate`, serialized by a FIFO mutex, so concurrent events never lose updates.
- **Ports:** background services depend on `BrowserPorts`, never on `chrome.*` directly; tests
  run them against `tests/support/fake-browser.ts`.
- **MV3 lifetime:** no correctness depends on in-memory state; startup (`app.start`) is idempotent
  and purges stale window bindings.

## Data model (schema v1)

| Key                        | Content                                                                                    | Shared by sync |
| -------------------------- | ------------------------------------------------------------------------------------------ | -------------- |
| `ow.meta`                  | `{ schemaVersion, deviceId }`                                                              | no             |
| `ow.workspaces`            | `{ [id]: { id, name, color, sortKey, tabs: [{ id, url, title }], createdAt, updatedAt } }` | yes (future)   |
| `ow.device`                | `{ bindings: { [windowId]: workspaceId }, settings: { showLauncherTab } }`                 | no             |
| session `ow.tabIdMap`      | live tab id -> stable saved tab id                                                         | no             |
| session `ow.lastActiveTab` | window id -> last non-launcher tab                                                         | no             |

- IDs are UUIDs; saved tab IDs stay stable across navigation and close/reopen.
- `sortKey` uses fractional indexing (base-36) so reorders on different devices merge.
- Captured URLs: `http`, `https`, `file` only; launcher and browser-internal pages are excluded.
- Migrations run at startup; data from a newer schema puts the extension in read-only mode.

## Testing

| Level       | Tooling                                    | Location            |
| ----------- | ------------------------------------------ | ------------------- |
| Unit        | Vitest, fast-check                         | `tests/unit`        |
| Integration | Vitest + fake browser                      | `tests/integration` |
| Component   | Vitest + jsdom + Testing Library           | `tests/component`   |
| E2E         | Playwright loading the real unpacked build | `e2e/`              |

- Coverage gate: 85% lines/branches/functions/statements on domain, storage, background, shared.
- E2E browser: `OW_BROWSER=chromium|msedge|brave` (headless by default; `OW_HEADLESS=0` shows
  windows). Branded Google Chrome (137+) ignores `--load-extension`, so Chrome coverage comes from
  Playwright Chromium. The E2E profile disables browser close-confirmation prompts.
- CI (GitHub Actions): lint, typecheck, unit/integration/component with coverage, build, E2E on
  Chromium.
