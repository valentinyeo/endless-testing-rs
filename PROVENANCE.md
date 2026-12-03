# Provenance

Endless Testing, on Rat Stack, bans comments in code (see AGENTS.md). Credit for borrowed code lives here instead.

| Code | Origin | Notes |
| --- | --- | --- |
| `packages/core/test/layer-composition.test.ts`, `packages/core/test/fixtures/layer-composition/` | [effect-solutions](https://github.com/kitlangton/effect-solutions/blob/09f82e6c5c928e7232cd32daf04d7c6a830b63f7/packages/website/docs/04-services-and-layers.md) | adapted from effect-solutions by Kit Langton (MIT) @ 09f82e6. The same-instance versus separate-instance example becomes a counted-construction fixture with independently written services. |
| `scripts/oxlint-plugin-xstate-effect.ts` | [statelyai/xstate](https://github.com/statelyai/xstate) `scripts/oxlint-plugin-xstate-effect.mjs` at `xstate@6.0.0-alpha.58` (commit `0748e1b`), MIT | Ported onto the typed `@oxlint/plugins` API with the same behavior. Diff the logic against upstream when refreshing. |
| `scripts/oxlint-plugin-effect-tests.ts` | [t3code](https://github.com/pingdotgg/t3code) `oxlint-plugin-t3code/rules/no-manual-effect-runtime-in-tests.ts` | Adapted. |
| `packages/core/src/config-service.ts` | [opencode](https://github.com/sst/opencode) `packages/opencode/src/effect/config-service.ts` | Pattern moved onto the Effect 4 API. |
| `packages/capability/test/mcp-harness.ts` | Effect's own `McpServer` tests | The server layer becomes a web handler; a fetch shim keeps the session headers. |
| `skills/security-audit/` | [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill/tree/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8), MIT, Copyright (c) 2025-2026 Cloudflare, Inc. | `SKILL.md` is adapted for defensive review. Other upstream files are unchanged. `RAT-STACK.md` and `UPSTREAM.md` are local additions. See `LICENSE` and `UPSTREAM.md` there. |
| `tools/oxlint/anti-slop/` | [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) at `c44ef22`, MIT; seven rules, their tests, and the Effect AST helper selectively merged from [K-Mistele/anti-slop](https://github.com/K-Mistele/anti-slop/tree/b7c1619b4d51b4815e89ba3700a975a6ec54b8c3), MIT | Vendored and owned; see `UPSTREAM.md` there for the exact selection, local diagnostics, tests, and rejected rules. Existing files retain upstream comments; new imports follow the local no-comments rule. |
| `tools/oxlint/landmines/` | [interfere-inc/landmines](https://github.com/interfere-inc/landmines/tree/2536897dfd8cd57fb33b1eeadbb42b58a7f9de13), MIT | Four testing rules and selected fixtures adapted without an npm dependency; `no-test-doubles` keeps a narrow subset of upstream's matchers and adds Effect `Layer.mock`. `UPSTREAM.md` records the copied paths, the rejected matchers, and the local budget check. |
