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
