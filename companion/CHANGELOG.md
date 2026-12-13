# Companion changelog

The companion app has its own versions. The extension's changes are in [../CHANGELOG.md](../CHANGELOG.md).

## [1.1.0] - 2026-12-13

First published version of the optional Windows app for OpenWorkspaces 1.6.0 or later. It shows the name and icon
of each workspace on its window, in the taskbar preview and in Alt+Tab.

**Install:** open `openworkspaces-companion-1.1.0-setup.exe` and follow the setup, then choose **Connect** in
the OpenWorkspaces settings under **Workspaces in the Windows taskbar**. No administrator rights are needed.
The app is not signed yet, so Windows may show "Windows protected your PC": choose **More info → Run
anyway**.

**See that it works:** the icon near the Windows clock is blue while a browser is connected. Click it for the
status and the settings. Windows may hide it behind the arrow next to the clock.

**Turn it off or quit:** right-click the icon. **Turn off** gives all windows their normal titles and icons
back until you choose **Turn on**. **Quit** also ends the app and its icon, until you open it from the Start
menu. The status also lists browsers that run in the background without any window.

**Check the download** (optional): compare the SHA-256 checksum, or run
`gh attestation verify openworkspaces-companion-1.1.0-setup.exe --repo paulomar/wkspaces`.

**Remove:** Windows Settings → Apps → OpenWorkspaces Companion.
