# Vision

Endless Testing runs A/B tests on a customer's site without a human in the loop. This repo is its whole product: one public repository on Rat Stack, deployed to Cloudflare, verified on GitHub-hosted runners.

Scope: `valentinyeo/endless-testing-rs`. Rat Stack pinned at `6ca2d60467d6c166580ca0343bcae2f3eca5b790`.

Audience: the agents and the one engineer who build and operate Endless Testing, and the customers who pay for it.

Status: Slice 1 scaffold. The Rat Stack fence is intact, the demo apps are gone, and the product shell renders the plan. Product resources arrive in later slices.

## Principles

These follow Lauren Tan's approach to environments that agents can trust.

1. Radical subtraction. Every file, package and dependency has to earn its place. If nothing imports it, delete it.
2. Make the easy path the right path. The fence (types, lint, Effect diagnostics, hooks, CI) rejects shortcuts, so an agent that takes the shortest route lands on the correct one.
3. Own the environment. A correction belongs on the hardest rung that can hold it: the codebase, then static analysis, then rules, then skills.
4. Limits alarm, they do not block. Budgeted rules warn and are tracked; the fence rules that protect correctness fail the build.
5. One source of truth. Pricing lives in `packages/core/src/plan.ts`. A contract lives once and every surface projects it.

## Shipping

- Ship lane: fast. Small verified commits go straight to `main`.
- Zero local builds. Installs, typechecks, tests and builds run on free GitHub-hosted runners. Deploys go to Cloudflare. No VPS builds, no self-hosted runners, no Vercel builds.
- One public repository. No secrets, no real personal emails, no private host details in it.
- A red `main` is reverted first and understood second.

## The product

One paid tier: `$299/mo`, or `$249/mo` billed `$2,988/yr`, with a 7-day trial. Customers sign up at `https://dash.endlesstesting.ai/`.

## Not goals

Support queues, compatibility promises, multiple repositories, a second paid tier, or any build that needs a machine we pay for.
