# OpenWorkspaces Companion

Optional Windows app that shows `<workspace> · <page title>` and the workspace icon on each browser
window. One small executable (C#, Native AOT) is both the installer and the app: the browser starts it
through Native Messaging and it ends with the connection. It has no window of its own, uses no network
and neither stores nor logs titles or names.

| Folder   | Content                                                                           |
| -------- | --------------------------------------------------------------------------------- |
| `App/`   | `Installer`, `Host` (message loop), `Session` (protocol), `Matcher`, `Labeler`    |
| `Tests/` | Unit tests with simulated windows and a temporary registry branch                 |
| `Probe/` | Test tool that records window titles and icons, independent from the app          |
| `e2e/`   | Scenario with a real browser: install, name, turn off, kill, update and uninstall |

## Development

Needs Windows, the .NET 10 SDK and, to publish, the "Desktop development with C++" workload of Visual
Studio.

```
dotnet test companion/Tests
dotnet publish companion/App -c Release -r win-x64 -o companion-build
dotnet publish companion/Probe -c Release -o probe-build
pnpm build
```

Then run `pnpm e2e:companion` with `OW_COMPANION_SETUP` (the built executable), `OW_COMPANION_PROBE`
(`probe-build/window-probe.exe`) and `OW_BROWSER`. It opens browser windows, and it installs and removes
the app for your Windows user; it refuses to run where the app is already installed. CI runs it on Edge
and Chromium. `--quiet` installs or, with `--uninstall`, removes without questions.

The protocol and the matching rules are described in
[../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md#windows-companion-app); releases in
[../docs/RELEASE.md](../docs/RELEASE.md#companion-app).

The executable contains parts of the .NET runtime (MIT license, © .NET Foundation and contributors).
