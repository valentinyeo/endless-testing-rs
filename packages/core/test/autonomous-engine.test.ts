import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { AiProvider } from "../src/ai-provider.js";
import type { AiGenerationResponse } from "../src/ai-provider.js";
import {
  DEFAULT_DECIDE_CONFIG,
  evaluateCircuitBreaker,
  validateCandidateVariant,
} from "../src/autonomous-engine.js";
import type {
  CandidateVariantDraft,
  CircuitBreakerInput,
  DecideArm,
} from "../src/autonomous-engine.js";
import type { VariantChange } from "../src/domain.js";
import {
  evaluatorOutcome,
  runAutonomousEvaluator,
} from "../src/evaluator-machine.js";
import type { EvaluatorInput } from "../src/evaluator-machine.js";
import {
  generatorOutcome,
  runVariantGenerator,
} from "../src/generator-machine.js";
import type { GeneratorInput } from "../src/generator-machine.js";

const safeChange: VariantChange = {
  applyTiming: "immediate",
  changeType: "text",
  enabled: true,
  innerHtml: "Start free today",
  once: true,
  selector: "#hero",
  selectorType: "css",
  sortOrder: 0,
};

const safeDraft: CandidateVariantDraft = {
  changes: [safeChange],
  claimSafetyFlags: [],
  claimsGrounded: true,
  clsDeltaMs: 0,
  consoleErrorCount: 0,
  copy: "Start free today",
  mobileOverflowPx: 0,
  name: "variant-a",
};

const SafetyBreakSchema = Schema.Literals([
  "empty-inner-html",
  "forbidden-brand-term",
  "ungrounded-claim",
  "mobile-overflow",
  "console-error",
  "cls-regression",
]);

type SafetyBreak = typeof SafetyBreakSchema.Type;

const draftFor = (kind: SafetyBreak): CandidateVariantDraft => {
  if (kind === "empty-inner-html") {
    return { ...safeDraft, changes: [{ ...safeChange, innerHtml: "" }] };
  }

  if (kind === "forbidden-brand-term") {
    return { ...safeDraft, copy: "An unapproved claim" };
  }

  if (kind === "ungrounded-claim") {
    return { ...safeDraft, claimsGrounded: false };
  }

  if (kind === "mobile-overflow") {
    return { ...safeDraft, mobileOverflowPx: 1 };
  }

  if (kind === "console-error") {
    return { ...safeDraft, consoleErrorCount: 1 };
  }

  return { ...safeDraft, clsDeltaMs: 1 };
};

const baseGeneratorInput: GeneratorInput = {
  adminAllowlist: [],
  allowedClaims: [],
  brandName: "Endless",
  compedPatterns: [],
  domainId: "site.example",
  email: "person@other.test",
  forbiddenClaims: ["guaranteed results"],
  forbiddenWords: ["unapproved"],
  monthlyCapUsd: 100,
  monthlySpendUsd: 0,
  pageHtml: "<html><body><h1>Hero</h1></body></html>",
  subscriptionStatus: "active",
  url: "https://site.example/",
};

const unpaidStatuses = Schema.NullOr(
  Schema.Literals([
    "canceled",
    "incomplete",
    "incomplete_expired",
    "past_due",
    "paused",
    "unpaid",
  ])
);

const providerFor = (response: AiGenerationResponse, calls: string[]) =>
  AiProvider.of({
    generateVariants: (request) => {
      calls.push(request.domainId);

      return Effect.succeed(response);
    },
  });

const healthyBreaker: CircuitBreakerInput = {
  clsDeltaMs: 0,
  consoleErrorCount: 0,
  controlConversions: 80,
  controlImpressions: 1000,
  minSampleForRateDrop: 100,
  mobileOverflowPx: 0,
  variantConversions: 220,
  variantImpressions: 1000,
};

const controlArm: DecideArm = {
  conversions: 80,
  impressions: 1000,
  isControl: true,
  requiresReview: false,
  variantId: "control",
};

const heroArm: DecideArm = {
  conversions: 220,
  impressions: 1000,
  isControl: false,
  requiresReview: false,
  variantId: "variant-a",
};

const baseEvaluatorInput: EvaluatorInput = {
  ageMs: 0,
  arms: [controlArm, heroArm],
  breaker: healthyBreaker,
  domainId: "site.example",
  killSwitchActive: false,
  testId: "test-1",
};

const BreakerTriggerSchema = Schema.Literals([
  "console_error",
  "mobile_overflow",
  "cls_regression",
  "conversion_crash",
  "healthy",
]);

type BreakerTrigger = typeof BreakerTriggerSchema.Type;

const breakerFor = (trigger: BreakerTrigger): CircuitBreakerInput => {
  if (trigger === "console_error") {
    return { ...healthyBreaker, consoleErrorCount: 1 };
  }

  if (trigger === "mobile_overflow") {
    return { ...healthyBreaker, mobileOverflowPx: 1 };
  }

  if (trigger === "cls_regression") {
    return { ...healthyBreaker, clsDeltaMs: 1 };
  }

  if (trigger === "conversion_crash") {
    return { ...healthyBreaker, variantConversions: 30 };
  }

  return healthyBreaker;
};

describe("variant generator gates", () => {
  it.effect.prop(
    "unpaid, uncomped, non-admin accounts are blocked before the AI provider runs",
    { email: Schema.String, subscriptionStatus: unpaidStatuses },
    ({ email, subscriptionStatus }) =>
      Effect.gen(function* blocksUnpaidAccounts() {
        const calls: string[] = [];

        const provider = providerFor(
          { drafts: [], estCostUsd: 0, model: "test-model" },
          calls
        );

        const outcome = yield* runVariantGenerator({
          ...baseGeneratorInput,
          adminAllowlist: [],
          compedPatterns: [],
          email,
          subscriptionStatus,
        }).pipe(Effect.provideService(AiProvider, provider));

        expect(generatorOutcome.$is("BlockedUnpaid")(outcome)).toBe(true);
        expect(calls).toStrictEqual([]);
      }),
    { arbitrary: { runs: 100 } }
  );

  it.effect.prop(
    "accounts at or above the monthly cap are blocked before the AI provider runs",
    { email: Schema.String, monthlyCapUsd: Schema.Finite },
    ({ email, monthlyCapUsd }) =>
      Effect.gen(function* blocksOverBudgetAccounts() {
        const calls: string[] = [];

        const provider = providerFor(
          { drafts: [], estCostUsd: 0, model: "test-model" },
          calls
        );

        const outcome = yield* runVariantGenerator({
          ...baseGeneratorInput,
          adminAllowlist: [],
          compedPatterns: [],
          email,
          monthlyCapUsd,
          monthlySpendUsd: monthlyCapUsd,
          subscriptionStatus: "active",
        }).pipe(Effect.provideService(AiProvider, provider));

        expect(generatorOutcome.$is("BlockedBudgetCap")(outcome)).toBe(true);
        expect(calls).toStrictEqual([]);
      }),
    { arbitrary: { runs: 100 } }
  );

  it.effect("paid accounts under the cap reach the AI provider once", () =>
    Effect.gen(function* generatesForPaidAccounts() {
      const calls: string[] = [];

      const provider = providerFor(
        { drafts: [safeDraft], estCostUsd: 0.2, model: "test-model" },
        calls
      );

      const outcome = yield* runVariantGenerator({
        ...baseGeneratorInput,
        email: "person@paid.test",
        subscriptionStatus: "active",
      }).pipe(Effect.provideService(AiProvider, provider));

      expect(generatorOutcome.$is("Ready")(outcome)).toBe(true);
      expect(calls).toHaveLength(1);
    })
  );

  it.effect.prop(
    "a comped account always clears the entitlement gate",
    { email: Schema.String, subscribed: Schema.Boolean },
    ({ email, subscribed }) =>
      Effect.gen(function* allowsCompedAccounts() {
        const calls: string[] = [];

        const provider = providerFor(
          { drafts: [safeDraft], estCostUsd: 0, model: "test-model" },
          calls
        );

        const outcome = yield* runVariantGenerator({
          ...baseGeneratorInput,
          adminAllowlist: ["@admin.test"],
          compedPatterns: ["@comped.test"],
          email: `${email}@comped.test`,
          subscriptionStatus: subscribed ? "active" : null,
        }).pipe(Effect.provideService(AiProvider, provider));

        expect(generatorOutcome.$is("Ready")(outcome)).toBe(true);
      }),
    { arbitrary: { runs: 50 } }
  );
});

describe("safety constitution", () => {
  it.prop(
    "unsafe drafts always fail with their violation code",
    { kind: SafetyBreakSchema },
    ({ kind }) => {
      const result = validateCandidateVariant(
        draftFor(kind),
        ["unapproved"],
        ["guaranteed results"]
      );

      expect(result.passed).toBe(false);
      expect(result.violations).toContain(kind);
    },
    { arbitrary: { runs: 60 } }
  );

  it("a grounded, sized and error-free draft passes", () => {
    const result = validateCandidateVariant(
      safeDraft,
      ["unapproved"],
      ["guaranteed results"]
    );

    expect(result).toStrictEqual({ passed: true, violations: [] });
  });

  it.effect(
    "only safe drafts reach the ready state and unsafe drafts are rejected",
    () =>
      Effect.gen(function* gatesDrafts() {
        const rejectedCalls: string[] = [];

        const rejectedProvider = providerFor(
          {
            drafts: [
              draftFor("forbidden-brand-term"),
              draftFor("console-error"),
            ],
            estCostUsd: 0.42,
            model: "test-model",
          },
          rejectedCalls
        );

        const rejected = yield* runVariantGenerator(baseGeneratorInput).pipe(
          Effect.provideService(AiProvider, rejectedProvider)
        );

        expect(generatorOutcome.$is("RejectedSafety")(rejected)).toBe(true);

        if (generatorOutcome.$is("RejectedSafety")(rejected)) {
          expect(rejected.violations).toContain("forbidden-brand-term");
          expect(rejected.violations).toContain("console-error");
        }

        expect(rejectedCalls).toHaveLength(1);

        const approvedCalls: string[] = [];

        const approvedProvider = providerFor(
          {
            drafts: [safeDraft, draftFor("mobile-overflow")],
            estCostUsd: 0.17,
            model: "test-model",
          },
          approvedCalls
        );

        const ready = yield* runVariantGenerator(baseGeneratorInput).pipe(
          Effect.provideService(AiProvider, approvedProvider)
        );

        expect(generatorOutcome.$is("Ready")(ready)).toBe(true);

        if (generatorOutcome.$is("Ready")(ready)) {
          expect(ready.approvedDrafts).toStrictEqual([safeDraft]);
          expect(ready.estCostUsd).toBe(0.17);
          expect(ready.model).toBe("test-model");
        }
      })
  );
});

describe("revenue circuit breaker", () => {
  it.prop(
    "every unsafe signal trips the breaker with its reason",
    { trigger: BreakerTriggerSchema },
    ({ trigger }) => {
      const decision = evaluateCircuitBreaker(breakerFor(trigger));

      if (trigger === "healthy") {
        expect(decision).toStrictEqual({ reason: "healthy", tripped: false });
      } else {
        expect(decision).toStrictEqual({ reason: trigger, tripped: true });
      }
    },
    { arbitrary: { runs: 30 } }
  );

  it.effect(
    "the evaluator machine enters circuit-broken on every unsafe signal",
    () =>
      Effect.gen(function* tripsBreaker() {
        const triggers: readonly BreakerTrigger[] = [
          "console_error",
          "mobile_overflow",
          "cls_regression",
          "conversion_crash",
        ];

        for (const trigger of triggers) {
          const outcome = yield* runAutonomousEvaluator({
            ...baseEvaluatorInput,
            breaker: breakerFor(trigger),
          });

          expect(evaluatorOutcome.$is("CircuitBroken")(outcome)).toBe(true);

          if (evaluatorOutcome.$is("CircuitBroken")(outcome)) {
            expect(outcome.reason).toBe(trigger);
          }
        }
      })
  );

  it.effect(
    "an active kill switch enters circuit-broken before evaluation",
    () =>
      Effect.gen(function* respectsKillSwitch() {
        const outcome = yield* runAutonomousEvaluator({
          ...baseEvaluatorInput,
          killSwitchActive: true,
        });

        expect(evaluatorOutcome.$is("CircuitBroken")(outcome)).toBe(true);

        if (evaluatorOutcome.$is("CircuitBroken")(outcome)) {
          expect(outcome.reason).toBe("kill_switch");
        }
      })
  );
});

describe("bayesian promotion", () => {
  it.effect(
    "a high-performing variant is promoted once it clears the pBest threshold",
    () =>
      Effect.gen(function* promotesWinner() {
        const outcome = yield* runAutonomousEvaluator(baseEvaluatorInput);

        expect(evaluatorOutcome.$is("Promoted")(outcome)).toBe(true);

        if (evaluatorOutcome.$is("Promoted")(outcome)) {
          expect(outcome.variantId).toBe("variant-a");
          expect(outcome.pBest).toBeGreaterThanOrEqual(
            DEFAULT_DECIDE_CONFIG.pBestThreshold
          );
        }
      })
  );

  it.effect("a variant flagged for review is never promoted", () =>
    Effect.gen(function* holdsReviewedVariant() {
      const outcome = yield* runAutonomousEvaluator({
        ...baseEvaluatorInput,
        arms: [controlArm, { ...heroArm, requiresReview: true }],
      });

      expect(evaluatorOutcome.$is("Promoted")(outcome)).toBe(false);
      expect(evaluatorOutcome.$is("Continued")(outcome)).toBe(true);
    })
  );

  it.effect("an under-sampled test keeps running", () =>
    Effect.gen(function* keepsUnderSampledTestRunning() {
      const outcome = yield* runAutonomousEvaluator({
        ...baseEvaluatorInput,
        ageMs: 1000,
        arms: [
          { ...controlArm, conversions: 8, impressions: 50 },
          { ...heroArm, conversions: 10, impressions: 50 },
        ],
      });

      expect(evaluatorOutcome.$is("Continued")(outcome)).toBe(true);
    })
  );

  it.effect("an expired tied test is inconclusive", () =>
    Effect.gen(function* expiresTiedTest() {
      const outcome = yield* runAutonomousEvaluator({
        ...baseEvaluatorInput,
        ageMs: DEFAULT_DECIDE_CONFIG.maxAgeMs + 1,
        arms: [
          { ...controlArm, conversions: 150, impressions: 1000 },
          { ...heroArm, conversions: 150, impressions: 1000 },
        ],
      });

      expect(evaluatorOutcome.$is("Inconclusive")(outcome)).toBe(true);
    })
  );
});
