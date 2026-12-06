# OpenWorkspaces

Edge-style, window-isolated browser workspaces for any Chromium browser
(Chrome, Edge, Brave), with local-first storage and cloud sync.

- Product overview and decisions: [docs/PRODUCT.md](docs/PRODUCT.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Planning: OpenSpec changes and specs in [`openspec/`](openspec)

## Install (unpacked)

```bash
pnpm install
pnpm build            # -> .output/chrome-mv3
```

Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`), enable
**Developer mode**, click **Load unpacked** and select `.output/chrome-mv3`.
The extension ID is always `bblpicoebkcelbigkaebbggeonbpogan`.

To sync through Google Drive, follow [docs/SETUP.md](docs/SETUP.md) once.

## Development

| Command                        | Purpose                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:edge`   | Dev build with reload                                                                   |
| `pnpm lint` / `pnpm typecheck` | Static checks                                                                           |
| `pnpm test` / `pnpm coverage`  | Unit, integration and component tests (coverage gate 85%)                               |
| `pnpm e2e`                     | Build + Playwright E2E (`OW_BROWSER=chromium\|msedge\|brave`, `OW_HEADLESS=0` to watch) |
| `pnpm check`                   | Everything above                                                                        |

## License

MIT - see [LICENSE](LICENSE).
