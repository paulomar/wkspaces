# Design: publish-chrome-web-store

## Context

- The extension ID comes from a key pair. The private key is in the ignored folder `.keys/` and matches
  the `key` in the manifest (verified 2026-12-12).
- The store rejects a first upload whose manifest has `key`. According to Chromium forum posts, adding
  the private key as `key.pem` to the first package makes the store keep the ID. No current official
  page was found for this, so the first upload is the test.
- The store API cannot create items, so the first upload is manual. API v2 accepts a service account;
  Google announced support for v1 only until October 2026.
- Sign-in uses an OAuth client whose redirect address contains the extension ID.

## Goals / Non-Goals

**Goals:** one tag updates every browser; no data loss when moving to the store; private key and store
credentials stay out of the repository and of CI logs.

**Non-Goals:** rollback tooling (a fix is a new version).

## Decisions

### D1. Keep the extension ID

The first package is built locally and includes `key.pem`. It is written to `.keys/first-upload/`, is
never sent to GitHub, and is deleted after the upload. Before submitting for review, the ID shown in the
dashboard is compared with the current one.

If the store assigns another ID, the item is not submitted and the work pauses with the options: try
again, or accept the new ID (new redirect address, new `extension-key.json`, spec change). Nothing has
been published at that point.
Rejected: accepting a new ID from the start, which forces a new redirect address for no benefit.

### D2. One build, two packages

`release:zip` keeps its output. `release:store` takes the same build, removes `key` from the manifest
and checks the file list against the rules in the spec. Both come from the same CI run.

### D3. Submission from CI

- A separate job after the GitHub release calls API v2 with a service account. Its key is a secret of
  the GitHub environment `chrome-web-store`, limited to `v*` tags, so pull requests cannot read it.
- The job uses a small script in the repository instead of a third-party action, so the credential is
  not handed to outside code.
- The job can be started by hand for an existing tag, and does nothing while the store is not set up.
- Rejected: OAuth refresh token (tied to the user's personal account and can expire). Keyless sign-in
  from GitHub is safer but needs more Google Cloud steps; it can replace the key later.

### D4. Privacy policy and site

`site/` is static HTML published with GitHub Pages at `https://paulomar.github.io/wkspaces/`, with no
scripts, cookies or analytics. The policy states what is stored in the browser, what goes to the user's
own Google Drive, that nothing goes to the developer, how to delete it, and the store's Limited Use
statement. The wording is checked against the code, not written from memory. The contact is the
repository's issues page, not an email address.

### D5. Google sign-in app in production

Only `drive.file` is requested, which this project's setup guide treats as non-sensitive, so full
verification should not be needed. No logo is uploaded, to avoid brand verification. If Google asks for
verification anyway, the app stays in Testing and the few users are added as test users.

### D6. Moving each browser

Both versions have the same ID and cannot be installed together, and removing the unpacked one deletes
its local data. The guide therefore orders: sync and export, remove the unpacked version, install from
the store, connect Drive, check the workspaces, and import the file only if something is missing.
The same steps are tried on a temporary profile before the user follows them. Device settings and
local backups are not synced, and the guide says so.

## Risks / Trade-offs

- [The store rejects the item or asks about `tabs`] → a justification is prepared per permission; the
  answer is handled before any later version.
- [A version is sent while the previous one is in review] → the job reports it and can be started again.
- [The private key leaks through the first package] → local folder only, deleted after the upload, and
  the CI package fails if it contains a key.
- [A bad version reaches everyone automatically] → CI gates stay mandatory; GitHub releases allow
  loading an older version by hand.

## Test strategy

- Unit: store package rules (no `key`, forbidden files, version) and the submission script against a fake
  store API (success, rejection, already in review, expired token, not set up).
- Component: privacy link per language.
- E2E: the store package loads and the extension starts; the existing suites run on the same build.
- Manual on the real store: ID, installation in the three browsers and Google sign-in.
