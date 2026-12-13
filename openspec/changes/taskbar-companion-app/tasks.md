# Tasks

## 1. Foundations

- [x] 1.1 Verify that Chrome, Edge and Brave accept `nativeMessaging` as an optional permission; pause if one does not
- [ ] 1.2 `companion/` solution with Native AOT build and tests; Windows CI job; verify that the runner can open and focus browser windows

## 2. Companion app

- [x] 2.1 Protocol: hello, icons, windows, validation and limits; unit tests
- [x] 2.2 Window matching from the POC, with scaling and several profiles; unit tests
- [x] 2.3 Labeling: title, PNG icon, change events, restore, leftovers of an ended copy; tests
- [x] 2.4 Install, update and uninstall for the current user, in Portuguese and English; tests that other programs' registrations stay

## 3. Extension

- [ ] 3.1 Native Messaging port, fake companion and `taskbar-companion` service: snapshots, versions, reconnection; unit and integration tests
- [ ] 3.2 Render workspace icons as PNG from the existing icon definitions; tests for the three styles
- [ ] 3.3 Device setting and commands, with the option off for existing installations; tests
- [ ] 3.4 "Advanced" section with all states, download, Windows warning help and privacy note, en and pt-BR; component tests

## 4. End-to-end

- [ ] 4.1 Windows scenario in CI on Edge and Chromium: install, label, title changes, turn off, kill and recover, uninstall
- [ ] 4.2 The same scenario locally on Brave and Chrome, after telling the user that windows will open

## 5. Release preparation

- [ ] 5.1 `companion-v*` release workflow: tests, installer, checksum, attestation, not marked as latest
- [ ] 5.2 Update README, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/RELEASE.md`, the privacy policy and the store texts
- [ ] 5.3 Code signing policy and ready-to-send SignPath Foundation request for the user

## 6. Release

- [ ] 6.1 CHANGELOG and version 1.6.0; all checks and coverage; pull request with green CI; squash-merge
- [ ] 6.2 Tag `companion-v1.0.0`, verify the published installer, then tag `v1.6.0`
- [ ] 6.3 User check with the downloaded installer: Windows warning, permission prompt, preview and Alt+Tab
- [ ] 6.4 Archive the change through a pull request with green CI
