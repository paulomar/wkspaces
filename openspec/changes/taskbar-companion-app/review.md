# Review: settings page and companion app (2026-12-13)

Reviewed after the first user test failed. Method: the real settings page in English, the installer texts,
the code, and measurements on Edge and Chromium in Windows CI with the real permission prompt.

## Defects

| # | Finding | Evidence |
|---|---------|----------|
| 1 | **The app is never started after the permission is granted.** `connectNative` does not exist in contexts that were already running: the service worker and the open page. | CI: `granted: true`, worker and page `connectNative is not a function`, state `failed` |
| 2 | The error says that the app "stopped several times" although it was never started, and the real reason is dropped. | `connect()` catches the exception without using it |
| 3 | E2E used a build with the permission already granted, so it could not see defect 1. | `companion/e2e/prepare.mjs` |

Measured remedies: a new page and a restarted worker can connect. A packed extension (installed like one
from the store) was running again 0.3 s after `chrome.runtime.reload()`.

## Settings page

| Criterion | Finding |
|-----------|---------|
| Clear | The section is called "Advanced", which says nothing about its content. The app is mentioned once, in small grey text. |
| Guided | The download appears only after the option is on. Nothing says that there are two steps. |
| Honest state | No state is shown while the option is off; errors do not say what to do. |
| Order | Options, actions and explanations have the same weight. "Import from Edge" is between two settings. |
| Visual | One flat column. Four styles of buttons, two of them the browser's default (Import, Choose file). One section has a border, the others do not. |
| Language | "OAuth client ID" is shown to everyone, also when the build already has one. |

## Companion app

| Criterion | Finding |
|-----------|---------|
| Context | The installer is a Yes/No message box. It does not say that it belongs to a browser extension, what it changes, or what comes next. |
| Presence | After the installation nothing is visible: no icon, no Start menu entry, no window. The user cannot tell whether it works. |
| Control | There is no way to see the state, open the settings or remove it, except in Windows Settings. |
| Identity | The program has the default Windows icon. |
