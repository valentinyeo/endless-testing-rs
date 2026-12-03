---
name: verify-endless-testing-rs
description: Prove a change to endless-testing-rs works by reading GitHub-hosted CI and driving the deployed Worker. Use before closing any ticket on this repo.
---

# Verify endless-testing-rs

Nothing builds, tests or typechecks on a VPS. Proof comes from GitHub-hosted CI and from the deployed Cloudflare Worker. Unit tests alone are not proof.

## Launch

1. Push the commit to `main` (ship lane `fast`): `git push origin main`.
2. Find the run for the exact head: `gh run list --repo valentinyeo/endless-testing-rs --branch main --limit 3`.
3. Wait for it with `gh run watch <run-id> --repo valentinyeo/endless-testing-rs --exit-status`. A run over 15 minutes is a failure of the lane: stop and fix or revert.
4. Download the build output when the change touches the Worker: `gh run download <run-id> --repo valentinyeo/endless-testing-rs --name turbo-runs --dir <empty-dir>`.

## Doctor

1. `gh run view <run-id> --repo valentinyeo/endless-testing-rs --json conclusion,jobs` shows `conclusion: success` for `checks`, `Gitleaks` and nothing skipped.
2. The `Report web Worker bundle size` step printed a `du -sh apps/web/dist` line.
3. A red lockfile step means `pnpm-lock.yaml` is stale: run the `Refresh lockfile` workflow with `gh workflow run refresh-lockfile.yml --repo valentinyeo/endless-testing-rs`, then pull.
4. `ship-ready-check` reports 5 of 5 `OK`: `PLAN_PICK_WORKER=1 ~/.local/bin/ship-ready-check`.

## Drive

1. After a deploy, request the home page: `curl -sSI https://endlesstesting.ai/` (or the `workers.dev` URL the deploy printed). Expect `200` and `content-type: text/html`.
2. Fetch the body: `curl -sS https://endlesstesting.ai/` and confirm it names the plan: `$299/mo`, `$249/mo` billed `$2,988/yr`, a 7-day trial, and a link to `https://dash.endlesstesting.ai/`.
3. For UI changes, open the page in the docked browser pane and take a screenshot, then look at it.

## Evidence

Post on the ticket: the CI run URL with its conclusion, the bundle size line, the `curl` status line, and the screenshot link for UI work. Say what was not checked.

## Cleanup

1. Remove any directory you downloaded artifacts into.
2. Close the browser tab you opened.
3. Leave `main` as pushed. If CI is red and cannot be fixed within the lane, revert the commit and push the revert.
