---
name: formal-verify-endless-testing-rs
description: "Verify high-consequence state-machine, kill-switch, entitlement, and production-resource invariants in endless-testing-rs with property-based checks on GitHub-hosted CI. Use whenever changing autonomous evaluator/generator machines, Thompson allocations, safety constitution, entitlement guards, or Alchemy Cloudflare resource policies."
---

# Formal Verification for endless-testing-rs

## Sync Record

- **Last confirmed commit:** `9b4da68` (`main`)
- **Tool:** `@effect/vitest` `it.prop` (FastCheck generated-input property checking over real TypeScript modules) running on GitHub Actions `ubuntu-latest` runners via `.github/workflows/ci.yml`.
- **Why this tool:** Every high-consequence invariant in this repo lives in pure TypeScript Effect/XState functions (state machines, Bayesian winner selection, Thompson sampling, entitlement gates, and Cloudflare resource adoption policies). Running generated-input property checks directly against the real code catches boundary, ordering, and parameter bugs without hand-model drift and runs inside the standard hosted CI budget (zero local VPS execution).

## Covered Targets and Invariants

1. **Autonomous Evaluator & Revenue Circuit Breaker**
   - **Files:** `packages/core/src/evaluator-machine.ts`, `packages/core/src/autonomous-engine.ts`
   - **Tests:** `packages/core/test/autonomous-engine.test.ts`
   - **Property:** Any variant with `consoleErrorCount > 0`, `mobileOverflowPx > 0`, `clsDeltaMs > 0`, or a >=50% conversion crash past `minSampleForRateDrop` trips the breaker and is never promoted; any variant with `requiresReview === true` never wins `decideBayesianTest`.
   - **Harm prevented:** Broken, layout-shifting, or revenue-crashing variants reaching live customer traffic.

2. **Variant Generator Entitlement & Safety Constitution Gate**
   - **Files:** `packages/core/src/generator-machine.ts`, `packages/core/src/domain.ts`, `packages/auth/src/entitlement.ts`
   - **Tests:** `packages/core/test/autonomous-engine.test.ts`, `packages/core/test/domain-policies.test.ts`, `packages/auth/test/entitlement.test.ts`
   - **Property:** Unpaid, rate-limited, or over-budget generation requests never invoke `AiProvider`; variants containing forbidden brand terms, ungrounded claims, or empty `innerHtml` fail `validateCandidateVariant`.
   - **Harm prevented:** Unpaid LLM spend abuse and off-brand or hallucinated claims shipping to customer sites.

3. **Kill-Switch & Sticky Allocation Protocol**
   - **Files:** `packages/core/src/allocations.ts`, `apps/web/src/server/edge-api.ts`, `apps/web/src/server/cloudflare-env.ts`
   - **Tests:** `packages/core/test/allocations.test.ts`, `apps/web/test/edge-api.test.ts`, `apps/web/test/cloudflare-env.test.ts`
   - **Property:** When `killSwitchActive` is true, `allocateFromSnapshot` returns `[]` for every visitor and known-allocation input; eligible `known` allocations always resolve as `sticky_client`; bot user agents are acknowledged without persisting non-bounce events.
   - **Harm prevented:** Kill switch failing to stop live mutations, visitor flicker across reloads, or bot traffic skewing Bayesian decisions.

4. **Production Cloudflare Resource Policy**
   - **Files:** `apps/infra/src/resources.ts`
   - **Tests:** `apps/infra/test/resources.test.ts`
   - **Property:** For every generated non-empty `stage !== "prod"`, `stageResourcePolicy` sets `adoptExisting: false` and `retainOnDestroy: false`, and D1/KV/R2/Analytics props never claim production resource names (`endlesstesting-prod`, `ALLOCATION_CANDIDATES_KV`, `endlesstesting-brand-docs`, `ab_events`).
   - **Harm prevented:** Preview or test deploys mutating or deleting production Cloudflare state.

## Bounds, Assumptions, and What Is Not Covered

- **Bounds:** Property checks run FastCheck's default generated-input suite per `it.prop` across strings, finite numbers, integers, and booleans; Bayesian evaluation uses seeded Monte Carlo sampling (`samples = 1000` by default).
- **Assumptions:** Cloudflare D1 SQLite transactions and Worker isolate isolation behave per Cloudflare runtime guarantees; network/KV eventual consistency is bounded by TTL and fallback reads.
- **Not covered:** Multi-region D1 write-ordering races across concurrent cron evaluator ticks, browser DOM mutation conflicts with third-party scripts, and external Cloudflare API outages.

## How to Run

Do **not** run `pnpm test` on any VPS. Verify via GitHub Actions:

1. Push changes to `main` (or a PR branch) and wait for the `CI` workflow:
   `gh run list --repo valentinyeo/endless-testing-rs --workflow CI --limit 3`
2. Inspect the `checks` job output and confirm all four test packages pass (`@endless-testing/core:test`, `@endless-testing/auth:test`, `@endless-testing/web:test`, `@endless-testing/infra:test`) with zero skipped tests.

## Proving a Check Can Fail

Before trusting a new or edited invariant, verify it catches a real break:
1. Introduce a scratch regression in a branch (for example, remove the `killSwitchActive` guard in `allocateFromSnapshot` or flip `adoptExisting` for non-prod in `stageResourcePolicy`).
2. Confirm the corresponding `it.prop` / test fails in GitHub CI with a concrete counterexample.
3. Revert the scratch regression and confirm CI returns green.

## Keeping in Step With the Code

Whenever a commit modifies any file listed in **Covered Targets and Invariants**, re-read the affected invariants, update or extend the property tests if the contract changed intentionally, verify green on GitHub CI, and advance **Last confirmed commit** above.
