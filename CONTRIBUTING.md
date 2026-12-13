# Contributing

Bug reports and ideas are welcome as [issues](https://github.com/paulomar/wkspaces/issues). Security
problems go through [SECURITY.md](SECURITY.md).

## Before you write code

Behavior changes are planned first: open an issue, then a change in [`openspec/`](openspec) with a
proposal, specs and tasks. Small fixes to docs or typos can go straight to a pull request.

## Development

1. `pnpm install` (Node 22), then `pnpm dev`. All commands are in the [README](README.md#development).
2. Work on a branch (`feat/...`, `fix/...`) and use [Conventional Commits](https://www.conventionalcommits.org/).
3. Code, comments and docs are in English. Texts shown to users need `en` and `pt_BR` in
   `public/_locales`.
4. Every behavior change comes with tests. Run `pnpm check` before opening the pull request; CI runs
   the same checks, a secret scan and the E2E suite on Chromium and Edge.

Contributions are accepted under the [MIT license](LICENSE).
