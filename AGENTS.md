# Agent instructions

Ship lane: fast

For a non-trivial task, start with `skills/rat-stack-mode`.

This file is the repo law for agents and contributors. It holds commands, validation rules, architecture constraints, and stop rules. Read `VISION.md` for intent before planning substantial work. `VISION.md` does not override this file.

## Origin

Endless Testing is built on [Rat Stack](https://github.com/joelhooks/rat-stack), pinned at commit `6ca2d60467d6c166580ca0343bcae2f3eca5b790`. We vendored it, cut every demo app and cartridge we do not use, and kept the full fence. Record any later Rat Stack pull here with its commit.

## Ship lane

`fast`. Small verified commits go straight to `main`. CI runs on GitHub-hosted `ubuntu-latest` runners and must finish in under 15 minutes. A red `main` is reverted, not debugged in place.

## Where work runs

- Zero local builds. Never run `pnpm install`, `pnpm build`, `pnpm test`, `pnpm check`, `tsc`, `vitest`, `oxlint`, or `wrangler` on a shared VPS. Installs, typechecks, tests and builds run on GitHub-hosted runners only.
- Free infrastructure only: public GitHub Actions minutes and Cloudflare. No self-hosted runners, no Vercel builds, no pay-per-use API calls in agents, tests or tooling.
- `pnpm-lock.yaml` is refreshed by the `Refresh lockfile` workflow (`gh workflow run refresh-lockfile.yml`), never by hand on a VPS.
- The repo is public. Commit no secrets, no real personal email addresses, no private host details. Use `<login>@users.noreply.github.com` for commit authors.

## Stack contract

Workspace `package.json` files declare the pinned stack. Keep dependencies exact. Repo-local config wins. Record drift instead of silently migrating the project.

- pnpm workspaces + Turborepo (`apps/*`, `packages/*`)
- Node `>=24.18.0` and pnpm `11.29.0`; do not replace pnpm with Bun or npm for installs
- Effect `4.2.0` and `@effect/platform-node` `4.2.0`. Every Effect package resolves to one runtime. Crypto lives in `effect/crypto/*`: `SecureRandom` and `Digest`.
- XState `6.0.0-beta.8` for finite lifecycles, retries, cancellation, and resumability
- `@xstate/effect` `1.0.0-beta.4` bridges the two: machines run as scoped Effects via `createEffectActor`, side effects are declared `createEffectLogic` actors. `vendor/README.md` keeps the rules for the next unpublished pin
- Tailwind CSS and `@tailwindcss/vite` `4.3.5` style `apps/web` on the existing CSS tokens. Keep the stylesheet and skip Tailwind Preflight.
- Alchemy `2.0.0-beta.87` with the `@alchemy.run/cloudflare`, `@alchemy.run/drizzle`, and `@alchemy.run/sql` providers (Infrastructure as Effects) for every cloud resource; declared in `apps/infra/alchemy.run.ts`, authenticated through Alchemy profiles, never through env vars in this repo. `@alchemy.run/test` `2.0.0-beta.87` runs the Worker runtime tests
- TypeScript `7.0.2` in strict mode, patched by `@effect/tsgo` `0.74.1` in `prepare` so the Effect language service diagnostics in `tsconfig.base.json` fail `tsc`, not just the editor. Escape hatch for a real boundary: `// @effect-diagnostics-next-line <rule>:off` with a reason
- `@yielded/effect-tsrs` `0.2.3` runs `typecheck` and `check` with `diagnostics --project tsconfig.json --strict --type-check`. Keep `ignoreEffectWarningsInTscExitCode` false. Patched `tsc` runs through `typecheck:tsc` and `typecheck:parity` at checker bumps (`pnpm bump:checkers`), not on every CI run. Report any checker disagreement.
- Plain tsrs `7.1.0-beta.tsrs6` stays in `typecheck:fast`. It has no Effect diagnostics; use `typecheck` or `check` for those.
- `@effect/vitest` `4.2.0` for every Effect test: `it.effect` and `it.layer(layer)`; `Effect.run*` and `ManagedRuntime.make` in test files are a lint error
- `@oxlint/plugins` `1.96.0` for the typed lint rules in `scripts/oxlint-plugin-*.ts` and the vendored [anti-slop](https://github.com/dmmulroy/anti-slop) rules in `tools/oxlint/anti-slop/` (all generic rules plus the Effect group, at `error`). The MIT rules from Landmines live in `tools/oxlint/landmines/`; `pnpm check:landmines` enforces exact, reasoned baseline entries.
- Oxlint `1.96.0` with Ultracite `8.3.2`, Oxfmt `0.81.0`, and Turborepo `2.11.13`
- varlock `1.25.0`: declare every env var in `.env.schema`, never read `.env.local` directly, run `pnpm env:check` after schema edits

The base Effect plugin owns diagnostic severity. Child configs may add exact `allowedUnstableApis` only for modules warned about in that scope. Do not use subtree prefixes, copy severity maps, or set `ignoreEffectWarningsInTscExitCode` to true.

## Packages and apps

- **`@endless-testing/capability`** (`packages/capability`): `defineContract`, `implement`, and the `toCommand`, `toHttpApi`, `toToolkit`, `toRpc`, and browser-safe `toWebMcp` projections. Code mode and the sandbox are cut.
- **`@endless-testing/core`** (`packages/core`): Shared contracts and handlers. `inspectFile` with its lifecycle machine and `FileInspector`; `AppConfig`; `plan.ts`, the single source of truth for pricing.
- **`@endless-testing/database`** (`packages/database`): `RunLog` and the `DatabaseVendor` choice (D1 or Hyperdrive Postgres), with each vendor's schema and migrations.
- **`@endless-testing/auth`** (`packages/auth`): Better Auth over the chosen `DatabaseVendor`: `Auth`, `CurrentPerson`, and the RPC middleware that provides it.
- **`@endless-testing/check-harness`** (`packages/check-harness`): Check harness used by the gates.
- **`@endless-testing/deploy`** (`packages/deploy`): Deploy driver, preflight and post-deploy checks.
- **`@endless-testing/web`** (`apps/web`): Effect UI on Vite, deployed as `Website` through `Cloudflare.Website.Vite` (`apps/web/src/website.ts`). Renders the product shell and plan summary from `@endless-testing/core`.
- **`@endless-testing/cli`** (`apps/cli`): Composition root projecting `packages/core` capabilities.
- **`@endless-testing/infra`** (`apps/infra`): Alchemy Stack `EndlessTesting`: the cloud footprint as one Effect program.

## Plan and pricing

`packages/core/src/plan.ts` is the only place pricing lives: `$299/mo`, or `$249/mo` billed `$2,988/yr`, one paid tier, a 7-day trial, dashboard `https://dash.endlesstesting.ai/`. Every surface imports it. Never hard-code a price elsewhere.

## Nouns

- **Contract**: `packages/core/src/contracts.ts`. Shared name, schemas, failure, annotations, approval setting.
- **Capability**: `packages/core/src/<name>.ts`. Binds one contract to its handler with `implement`.
- **Projection**: `packages/capability/src/to-<surface>.ts`. Exposes implemented capabilities on one runtime surface.
- **Machine**: `packages/core/src/<name>-machine.ts`. Owns one finite domain lifecycle.
- **Feature**: `apps/web/src/features/<name>/`. Thin route and view that read the Model and send Messages.
- **Client**: `apps/web/src/client/<name>/`. Owns the Effect UI component's Model, Messages, update, and named Commands.

## Commands

- **`pnpm install`**: Install workspace dependencies (CI only)
- **`pnpm dev`**: Run `apps/web` under `vite dev` through portless (local developer machines only, never a shared VPS)
- **`pnpm check`**: Typecheck, verify formatting, and run type-aware linting
- **`pnpm lint`**: Type-aware lint plus format check only
- **`pnpm fix`**: Apply Oxfmt and safe Oxlint fixes
- **`pnpm test`**: Run the Vitest suites
- **`pnpm build`**: Compile package outputs
- **`pnpm typecheck`**: Strict effect-tsrs checks for workspaces and root scripts
- **`pnpm typecheck:fast`**: Fast feedback with no Effect diagnostics; `pnpm check` is the gate
- **`pnpm infra:plan`**: Preview the Alchemy Stack diff without applying
- **`pnpm infra:deploy`**: Apply the Stack
- **`pnpm deploy:plan` / `pnpm deploy:prod` / `pnpm deploy:rollback`**: Production deploy driver
- **`pnpm turbo run check test build --summarize`**: The gate. Runs in GitHub Actions on every push to `main`
- **`pnpm turbo:summary --surface <pr|main|nightly|local>`**: Print one safe JSON line per `.turbo/runs/*.json` artifact

Every CI path runs build, check, and test work through Turbo, and every invocation leaves a summary (`--summarize` or `TURBO_RUN_SUMMARY=true`).

## Fence (cheating is uncomfortable)

Why lives in `AGENTS.md` / `VISION.md`. The stack and hooks are the enforceable fence. Fence wins over prose.

- Lefthook pre-commit checks and tests a private checkout of the Git index. CI and the gate run the whole repo. `check` runs strict effect-tsrs; floating Effects and warning-level Effect diagnostics fail.
- Agents must not use `git … --no-verify` (or equivalent hook bypass)
- Blocked by: Pi `.pi/extensions/git-interceptor`, Cursor `.cursor/hooks.json`, Claude Code `.claude/settings.json`
- Policy source: `scripts/vcs-command-policy.js`

If a hook fails, fix the failure. Do not disable the fence.

## Source-first Effect / XState work

Before writing, reviewing, or refactoring Effect or XState code, read the installed Effect package's `AGENTS.md` first, for example `packages/core/node_modules/effect/AGENTS.md`. Then inspect vendored source for the pinned versions. Populate mirrors with `pnpm vendor:agent-sources` on a developer machine. Mirrors are reference material, not runtime dependencies, and are never committed.

## Source control

Preserve existing work. Inspect status before editing, stage only files changed for the current task, and do not commit generated output, secrets, or populated `.agent_sources/github.com/` trees. Never pass `--no-verify` to git.

## Project law

- One contract, every surface. Define schemas and metadata with `defineContract`; bind a server-side handler with `implement` and add the capability to `capabilities`. CLI, HTTP, MCP, RPC, and WebMCP are projections in `packages/capability`. Do not add a command, route, or tool handler that bypasses its contract.
- Schemas are the contract. Input, output, and failure are Effect `Schema`; JSON Schema and OpenAPI are derived from them, never hand-written.
- In-process lifecycles are machines. Finite modes, retries, and cancellation inside one process live in XState machines started with `createEffectActor`; side effects live in declared `createEffectLogic` actors, never inline.
- Tautological tests considered harmful. Change-detector tests considered harmful. Do not create regression tests for bug fixes without a genuine gap in behavior testing.
- Prefer property and model tests over example tests. A domain rule is an `it.prop` over Effect `Arbitrary` inputs; anything with history is a model checked over generated command sequences. Keep example tests for seams. Plant a bug before trusting a new property: it must fail.
- Errors are part of the interface. Name the failure, keep its source context, say how to fix it, and fail at the boundary. Fence messages read `<what>. <why>. Fix: <step>`, and the step names a command, file, or replacement in a code span.
- No comments in code. `no-comments/no-comments` bans them. Say it in a name, a type, a test, a commit message, or here. Two kinds survive: tool directives, with the reason inline after `--`, and a one-line `SAFETY:` invariant above a type assertion.
- Diagnostic and lint overrides are targeted and explained: `// @effect-diagnostics-next-line <rule>:off -- <reason>` and `// oxlint-disable-next-line <rule> -- <reason>`. Every type assertion carries a one-line `SAFETY:` comment naming the invariant it relies on.
- Hot pink (`--accent`, #ff1493) is the only accent. `--accent-text` is the only pink text, at most one thing per screen, plus focus.
- Pins stay exact. `pnpm check:release-age-exclusions` rejects exact-version exceptions once the release-age window ends.

## Architecture

- `rat-stack-boundaries/no-core-adapters` keeps provider adapters out of core. Core owns job-shaped ports; adapter packages implement them, and apps provide them at composition.
- `rat-stack-boundaries/no-cross-layer-imports` enforces dependency direction: `apps/cli` → `packages/core` → `packages/capability` → Effect/XState. Packages do not import apps; `packages/capability` does not import domain code; `apps/infra` owns its Stack wiring.
- `rat-stack-boundaries/no-browser-server-imports` applies to `apps/*/src/features/**` and `apps/*/src/client/**`. Browser modules may import only browser-safe subpaths of core and capability. `rat-stack-boundaries/no-hand-rolled-surface` keeps `Rpc.make`, `RpcGroup.make`, `HttpApi*`, `Tool.make`, and `Toolkit.make` inside `packages/capability`.
- `packages/core/src/file-inspector.ts` is the reference service shape: a `Context.Service` class whose `make` captures its dependencies so its methods carry no requirements, with `static layer` beside it. `packages/core/src/config-service.ts` derives a service from Effect `Config`; `AppConfig` mirrors `.env.schema`.
- `packages/core/src/inspect-machine.ts` is the reference shape for a lifecycle: the machine owns states, declared `createEffectLogic` actors own side effects and typed failures, `join` plus `Effect.orDie` hands the outcome back to Effect.
- Effect-backed machines start only under `createEffectActor`, never `createActor`.
- `apps/cli/src/surfaces.ts` is the only place projections are instantiated.

## Worker autonomy ladder

A worker acts at the lowest rung that applies. Climb only when the rung below does not cover the step.

- **0, do it**: Fix your own red CI, failing hook, or stale lockfile. Read, edit, and test inside your write scope.
- **1, do it and report**: Commit on `main`. Tighten a test. Edit docs. Report what changed and which checks ran.
- **2, ask the owner**: A choice that changes scope, a guarantee, or the design, where the repo does not decide.
- **3, owner sign-off**: Everything in "Needs owner sign-off" below.
- **Never**: `--no-verify` or any hook bypass. Force-pushing `main`. Secrets or customer data in the repo.

## Boundaries and sign-off

- Safe by default: adding a capability in `packages/core` and wiring it into `capabilities`; new or tightened tests; a targeted diagnostic override with a written reason; docs edits; tightening a lint rule; adding or changing a dependency at an exact pin once CI passes.
- Needs owner sign-off: any edit to `oxlint.config.ts`, the diagnostics map in `tsconfig.base.json`, `lefthook.yml`, or `scripts/vcs-command-policy.js` that loosens the fence; `pnpm infra:destroy`, and a deploy whose plan replaces or deletes a resource; widening permissions or adding a runtime that reaches the network; exposing `serve` or `mcp` beyond localhost; vendoring a package as a `file:` tarball; deleting `.agent_sources/` or `vendor/`.
