## 1. Background

- [x] 1.1 `UiApi.extensionVersion()` (manifest) and `getBytesInUse` on the storage port; fake support
- [x] 1.2 `snapshot.list` returns `{ snapshots, bytesInUse }`; integration test

## 2. UI

- [x] 2.1 Settings header shows `v<version>`
- [x] 2.2 Backups: location note, size used, retention limits; locale strings en + pt-BR
- [x] 2.3 Component tests (header version, backups note/size/limits)

## 2b. Accent-insensitive filter

- [x] 2b.1 `filterWorkspaces` folds accents and case on both sides; unit + property tests; launcher component test

## 3. E2E and docs

- [x] 3.1 E2E: settings shows the package version and the backups note; the launcher filter finds "Música" with "musica"
- [x] 3.2 README backups section, CHANGELOG.md (1.3.0), package.json version 1.3.0; docs/ARCHITECTURE.md if the port changes are worth noting

## 4. Release

- [x] 4.1 `pnpm check`, coverage gate, E2E on Chromium and Edge locally; archive the change on the branch, PR, green CI, squash-merge, tag `v1.3.0`, delete the branch
