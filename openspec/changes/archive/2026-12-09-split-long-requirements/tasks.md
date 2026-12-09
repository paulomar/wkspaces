# Tasks

## 1. Split the requirements

- [x] 1.1 Check that every SHALL statement and scenario of the three original requirements appears exactly once in the delta specs (no wording change besides the split)
- [x] 1.2 `openspec validate split-long-requirements --strict` passes

## 2. Archive and merge

- [x] 2.1 Archive the change on branch `docs/split-long-requirements`; `openspec validate --all` reports no "Requirement text is very long" info
- [x] 2.2 Commit, push, open PR, wait for green CI, squash-merge, delete the branch (no version bump or tag: specs only, no code)
