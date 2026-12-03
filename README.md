# endless-testing-rs

Endless Testing, rebuilt on [Rat Stack](https://github.com/joelhooks/rat-stack) (pinned at `6ca2d60467d6c166580ca0343bcae2f3eca5b790`): Effect 4, XState 6 with `@xstate/effect`, Alchemy on Cloudflare, and the full lint and typecheck fence.

Ship lane: fast. Everything builds and tests on GitHub-hosted runners. Nothing builds on a VPS.

## Layout

- `apps/web`: Effect UI on Vite, deployed as a Cloudflare Worker `Website`. Renders the product shell and plan summary.
- `apps/cli`: projects `packages/core` capabilities as a CLI, HTTP API and MCP toolkit.
- `apps/infra`: the Alchemy Stack `EndlessTesting`.
- `packages/capability`: contracts, `implement`, and the projections.
- `packages/core`: shared contracts and handlers, `AppConfig`, and `plan.ts` (the one place pricing lives).
- `packages/database`, `packages/auth`, `packages/check-harness`, `packages/deploy`: cartridges kept for later slices.

## Plan

One paid tier: `$299/mo`, or `$249/mo` billed `$2,988/yr`. 7-day trial. Dashboard: https://dash.endlesstesting.ai/

## Gate

CI runs on every push to `main`:

```sh
pnpm turbo run check test build --concurrency=2 --summarize
```

Run it on GitHub Actions, not on a shared server. Refresh `pnpm-lock.yaml` with the `Refresh lockfile` workflow.

## Rules

Read `AGENTS.md` for the repo law and `VISION.md` for intent.

## License

MIT. See `LICENSE` and `PROVENANCE.md` for the Rat Stack origin.
