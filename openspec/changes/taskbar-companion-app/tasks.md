# Tasks

## 1. Foundations

- [x] 1.1 Verify that Chrome, Edge and Brave accept `nativeMessaging` as an optional permission; pause if one does not
- [x] 1.2 `companion/` solution with Native AOT build and tests; Windows CI job; verify that the runner can open and focus browser windows

## 2. Companion app

- [x] 2.1 Protocol: hello, icons, windows, validation and limits; unit tests
- [x] 2.2 Window matching from the POC, with scaling and several profiles; unit tests
- [x] 2.3 Labeling: title, PNG icon, change events, restore, leftovers of an ended copy; tests
- [x] 2.4 Install, update and uninstall for the current user, in Portuguese and English; tests that other programs' registrations stay

## 3. Extension

- [x] 3.1 Native Messaging port, fake companion and `taskbar-companion` service: snapshots, versions, reconnection; unit and integration tests
- [x] 3.2 Render workspace icons as PNG from the existing icon definitions; tests for the three styles
- [x] 3.3 Device setting and commands, with the option off for existing installations; tests
- [x] 3.4 First settings section with all states, download, Windows warning help and privacy note, en and pt-BR; component tests

## 4. End-to-end

- [x] 4.1 Windows scenario in CI on Edge and Chromium: install, label, title changes, turn off, kill and recover, uninstall
- [ ] 4.2 The same scenario locally on Brave and Chrome, after telling the user that windows will open

## 5. Revision after the first user test (`review.md`)

- [x] 5.1 Reproduce the failed connection with the real permission prompt in CI; measure the remedies
- [x] 5.2 Connect after the permission without a manual reload: restart once, open the settings again, keep windows; show and log the real reason of failures; unit and integration tests
- [x] 5.3 `open-settings` message; the settings page is opened or focused; tests
- [x] 5.4 Settings page: shared styles, groups and header; every section uses them; both languages, light and dark
- [x] 5.5 "Windows taskbar" section: illustration, explanation, steps, all states; component tests
- [x] 5.6 Companion: program icon, setup, removal and status with task dialogs, Start menu entry, both languages; tests
- [x] 5.7 Companion: icon near the clock, reports from the browser copies, menu; tests
- [x] 5.8 Windows CI: real permission, setup, icon and status, with pictures; visual review of every picture
- [x] 5.9 Update README, companion README, changelogs, architecture, product, privacy and store texts

## 6. Release preparation

- [x] 6.1 `companion-v*` release workflow: tests, installer, checksum, attestation, not marked as latest
- [x] 6.2 Update README, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/RELEASE.md`, the privacy policy and the store texts
- [x] 6.3 Code signing policy and ready-to-send SignPath Foundation request for the user

## 7. Second revision after the user's installation

- [x] 7.1 Labels: comparison every second and on any title change, order of last use, correction by focus, waiting windows; unit tests
- [x] 7.2 App: `off`/`quit` mode, menu and status buttons, browsers in the background, version 1.1.0; unit tests
- [x] 7.3 Extension: order of last use, app modes, quiet reconnection after quit, settings page states; tests
- [x] 7.4 Icons file on Drive, restore after an older device, steadier and clearer warning; unit and integration tests
- [x] 7.5 Google sign-in: account in the renewal, kept during the own restart, visible when lost; tests
- [x] 7.6 Windows CI: late titles, equal windows, off/on, quit and open again, with pictures; all suites, coverage, docs

## 8. Release

- [ ] 8.1 CHANGELOG and version 1.6.0; all checks and coverage; pull request with green CI; squash-merge
- [ ] 8.2 Tag `companion-v1.1.0`, verify the published installer, then tag `v1.6.0`
- [ ] 8.3 User check with the downloaded installer: Windows warning, permission prompt, preview and Alt+Tab
- [ ] 8.4 Archive the change through a pull request with green CI
