# Security policy

Only the [latest release](https://github.com/paulomar/wkspaces/releases/latest) receives fixes.

## Report a vulnerability

Please do not open a public issue. Use
[Report a vulnerability](https://github.com/paulomar/wkspaces/security/advisories/new), which is
visible only to you and the maintainer. Include the version, the browser and the steps to reproduce.
This is a personal project: reports are handled as soon as possible, without a guaranteed deadline.

## What is public by design

- `extension-key.json` holds the extension's **public** key, which fixes its ID.
- The OAuth client ID in release builds identifies the app to Google; no client secret is used.
