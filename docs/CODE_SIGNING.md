# Code signing policy

Applies to the Windows installer of [OpenWorkspaces Companion](../companion/README.md). The browser
extension is signed by the Chrome Web Store.

**Current state: releases are not signed yet.** A certificate from SignPath Foundation will be requested.
From the first signed release on, this applies:

> Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
> [SignPath Foundation](https://signpath.org)

## Rules

- Only installers built by the `Companion release` workflow from a `companion-v*` tag of this repository
  are published. Nothing is built or signed on a personal computer.
- Every signing request is approved by hand.
- Product name and version in the file match the release.
- Everyone with a role below uses multi-factor authentication on GitHub and SignPath.

## Roles

- Authors, committers and reviewers: [paulomar](https://github.com/paulomar)
- Approvers: [paulomar](https://github.com/paulomar)

Changes proposed by others are reviewed by a committer before they are merged.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested
by the user or the person installing or operating it. See also the
[privacy policy](https://paulomar.github.io/wkspaces/privacy/).

## Verify an unsigned release

```
gh attestation verify openworkspaces-companion-<version>-setup.exe --repo paulomar/wkspaces
```

confirms that the file was built by this repository's workflow. Each release also has a SHA-256 checksum.

## Request to SignPath Foundation (maintainer)

The project must already have a published release, so send it after `companion-v1.0.0`, at
<https://signpath.org/apply>. Turn on two-factor authentication on GitHub first. The form could not be
read when this was written; texts for the likely questions:

- **Project:** OpenWorkspaces Companion. **License:** MIT. **Repository:**
  `https://github.com/paulomar/wkspaces`. **Home page:** `https://paulomar.github.io/wkspaces/`.
- **Download page:** `https://github.com/paulomar/wkspaces/releases/tag/companion-v1.0.0`.
- **Code signing policy:** this page. **Privacy policy:** `https://paulomar.github.io/wkspaces/privacy/`.
- **Description:** Optional Windows app for the OpenWorkspaces browser extension. It shows the name and
  icon of each workspace on its browser window, in the taskbar preview and in Alt+Tab. It is started by
  the browser through Native Messaging, installs for the current user without administrator rights, uses
  no network, and has an uninstaller listed in Windows Settings.
- **Artifact:** one x64 executable (C#, .NET Native AOT), built by GitHub Actions.
- **Reason:** without a signature Windows SmartScreen warns every user.

Their conditions: <https://signpath.org/terms.html>. Approval is not guaranteed.
