# Release procedure

1. On the release branch: update `CHANGELOG.md` (section `## [x.y.z] - date`) and the version in
   `package.json`; run `pnpm check` and the E2E matrix (`OW_BROWSER=chromium|msedge|brave`).
2. Do the manual checklist below on a build of the branch (`pnpm build`, load unpacked).
3. Archive the OpenSpec change on the branch, open the PR, wait for green CI, squash-merge with
   `gh pr merge <number> --squash --author-email <no-reply address>`. GitHub writes the merge commit
   itself and ignores the local Git configuration: without the option, or the account setting "Keep my
   email addresses private", it publishes the account's private address.
4. On `main`: `git tag -a vx.y.z -m "..."` and `git push origin vx.y.z`. The `Release` workflow
   checks the tag against `package.json`, builds `openworkspaces-x.y.z.zip` and publishes the
   GitHub release with the changelog section as notes. The OAuth client ID baked into the zip
   comes from the repository variable `WXT_GOOGLE_CLIENT_ID` (Settings -> Secrets and
   variables -> Actions -> Variables); without it users paste their own in the settings page.
5. The `store` job then submits the same build to the Chrome Web Store (idle until
   [store/SETUP.md](store/SETUP.md) is done). Google reviews it before browsers update. If the job
   fails, the GitHub release is not affected; start it again with
   `gh workflow run release.yml --ref vx.y.z`. If the screens changed, regenerate the images with
   `pnpm store:images` and replace them in the dashboard.

## Companion app

The Windows app has its own version, changelog (`companion/CHANGELOG.md`) and tags.

1. Set the same version in `companion/App/App.csproj` and in `COMPANION_VERSION`
   (`src/shared/companion.ts`, the release that the extension offers; a test compares both).
2. After the merge: `git tag -a companion-vx.y.z -m "..."` and push the tag. The `Companion release`
   workflow tests, builds and publishes the installer, its checksum and a build attestation. It never
   becomes the repository's "latest" release and nothing goes to the Chrome Web Store.
3. Publish the companion **before** an extension version that offers it.
4. Download the installer in a browser and check: Windows warning, installation, the browser's permission
   question, icon near the clock, names and icons in the preview and Alt+Tab, removal in Windows Settings.

The `Companion` workflow keeps pictures of the setup, the icon's menu and the status window in the artifact
`companion-images`; `pnpm ui:images` takes pictures of the settings page. Look at them after changing texts.

A new protocol number (`COMPANION_PROTOCOL`, `Session.Protocol`) is only needed when old and new versions
cannot work together. Signing: [CODE_SIGNING.md](CODE_SIGNING.md).

## Manual checklist

Automated tests cover everything with a fake Drive; these need real browsers and a real
Google account.

- [ ] Chrome, Edge and Brave: **Connect Google Drive** shows Google's sign-in, then
      "Connected as <email>"; the `OpenWorkspaces` folder appears in Drive.
- [ ] Second browser with workspaces: the wizard appears; "Merge both" keeps both sides.
- [ ] Rename a workspace in one browser: the other shows it within ~30 s.
- [ ] Confirm-before-apply: "Update available" + Apply updates the open window.
- [ ] After an hour (token expiry), syncing continues without a prompt; if not, "Sign in again"
      works.
- [ ] Restart the browser: windows are reattached to their workspaces.
- [ ] Edge: import an Edge workspace window by creating a workspace in it (answer Import).
