# Scaffold and CI

Behavior: a push to `main` runs the full Rat Stack fence on a GitHub-hosted runner in under 15 minutes, and a secret scan runs beside it.

## Prove it

1. `gh run list --repo valentinyeo/endless-testing-rs --branch main --limit 3` shows `CI` and `Gitleaks` for the head commit.
2. `gh run view <run-id> --repo valentinyeo/endless-testing-rs --json conclusion` returns `success` for both.
3. `gh run view <run-id> --repo valentinyeo/endless-testing-rs --log | grep -E "check|test|build"` shows `pnpm turbo run check test build` finished with no failed tasks.
4. `PLAN_PICK_WORKER=1 ~/.local/bin/ship-ready-check` prints `OK` for all 5 items.

## Known state

`pnpm-lock.yaml` is refreshed by the `Refresh lockfile` workflow, never on the VPS.
