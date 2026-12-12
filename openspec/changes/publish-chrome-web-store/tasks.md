# Tasks

## 1. Package

- [ ] 1.1 `release:store` script: same build, no `key`, file checks; unit tests and an E2E run that loads the package
- [ ] 1.2 Local-only command for the first package with `key.pem` in `.keys/first-upload/`; test that the CI package rejects a key

## 2. Privacy and site

- [ ] 2.1 `site/` with home page and privacy policy (en and pt-BR), checked against the code's data flows; publish with GitHub Pages
- [ ] 2.2 Privacy link in the settings page with both locales; component tests

## 3. Store material

- [ ] 3.1 `docs/store/listing.md`: name, descriptions (en and pt-BR), single purpose, permission justifications, data-use answers
- [ ] 3.2 Script that takes 1280x800 screenshots with sample workspaces in both languages, and the promotional tile

## 4. Submission

- [ ] 4.1 Submission script for API v2, with tests against a fake store API
- [ ] 4.2 Store job in `release.yml` in the environment `chrome-web-store`, also startable by hand, idle until set up
- [ ] 4.3 `docs/store/SETUP.md`: user steps for the developer account, first upload, service account and sign-in app in production

## 5. Release v1.5.0

- [ ] 5.1 Migration guide, with its steps tried on a temporary profile; update README, `docs/SETUP.md`, `docs/RELEASE.md`, `docs/PRODUCT.md` and `docs/ARCHITECTURE.md`
- [ ] 5.2 CHANGELOG and version 1.5.0; all checks, coverage and E2E on Chromium, Edge and Brave
- [ ] 5.3 Pull request, green CI, squash-merge, tag `v1.5.0`

## 6. Store (with the user)

- [ ] 6.1 User: developer account and first upload as unlisted; verify that the ID is unchanged before submitting for review
- [ ] 6.2 User: service account and secret; then verify the connection without submitting
- [ ] 6.3 User: sign-in app in production
- [ ] 6.4 After approval: verify installation and Google sign-in in Chrome, Edge and Brave; then the user moves each browser with the guide

## 7. Close

- [ ] 7.1 Archive the change through a pull request with green CI
