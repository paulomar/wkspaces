# Proposal: publish-chrome-web-store

## Why

OpenWorkspaces is installed by hand in each browser, so a forgotten browser keeps an old version;
before v1.4.1, an older version that was still syncing could erase icons. A store item updates Chrome,
Edge and Brave by itself and makes it easy for a few other people to install.

## What Changes

- An **unlisted** Chrome Web Store item (installable only through its link) for Chrome, Edge and Brave.
- The item is meant to keep the current extension ID, so Google sign-in and the local build keep
  working (verified on the first upload, design D1).
- A store package built without the manifest `key`, checked before every upload.
- Pushing a version tag also uploads and submits that version to the store, with no manual step.
- A small public site with the privacy policy, in English and Portuguese, linked from the settings page.
- Store texts, permission justifications and screenshots kept in the repository.
- A guide to move each browser from the unpacked version to the store version.
- The Google sign-in app leaves "Testing", so people do not have to be registered one by one.
- Released as v1.5.0.

### Out of scope

- A public (searchable) listing, the Edge Add-ons store and promotion.
- New extension permissions.

`prepare-public-repository` must be merged before this one: the privacy policy site needs it.

### What only the user can do

Pay the one-time developer fee (US$ 5) and turn on two-step verification; upload the first package and
accept the store's terms; create the service account in Google Cloud; switch the sign-in app to
production. `docs/store/SETUP.md` gets exact instructions for each step.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release`: store package and automatic store submission.
- `settings-page`: link to the privacy policy.

## Impact

- `wxt.config.ts`, `scripts/`, `release.yml`, `Settings.svelte`, both locales, `docs/`, new `site/`.
- New GitHub environment `chrome-web-store` with one secret, used only by the release of `v*` tags.
- Google reviews every version, so an update can take days to reach the browsers.
