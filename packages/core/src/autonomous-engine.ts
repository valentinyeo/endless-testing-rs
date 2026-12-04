import { Schema } from "effect";

import { randBeta, seededRng } from "./allocations.js";
import { evaluateSafetyConstitution } from "./domain.js";
import type {
  ClaimSafetyFlag,
  SafetyConstitutionResult,
  VariantChange,
} from "./domain.js";

export interface DecideArm {
  readonly conversions: number;
  readonly impressions: number;
  readonly isControl: boolean;
  readonly requiresReview: boolean;
  readonly variantId: string;
}

export interface DecideConfig {
  readonly maxAgeMs: number;
  readonly minImpressions: number;
  readonly pBestThreshold: number;
  readonly samples: number;
}

export const DecideArmSchema = Schema.Struct({
  conversions: Schema.Finite,
  impressions: Schema.Finite,
  isControl: Schema.Boolean,
  requiresReview: Schema.Boolean,
  variantId: Schema.NonEmptyString,
});

export const DEFAULT_DECIDE_CONFIG: DecideConfig = {
  maxAgeMs: 30 * 24 * 60 * 60 * 1000,
  minImpressions: 100,
  pBestThreshold: 0.95,
  samples: 1000,
};

export type BayesianDecision =
  | {
      readonly kind: "winner";
      readonly pBest: number;
      readonly variantId: string;
    }
  | { readonly kind: "inconclusive" }
  | {
      readonly kind: "continue";
      readonly leaderPBest: number;
      readonly leaderVariantId: string | null;
    };

const DEFAULT_DECIDE_SEED = "endless-autonomous-engine";

export const decideBayesianTest = (
  arms: readonly DecideArm[],
  ageMs: number,
  config: DecideConfig = DEFAULT_DECIDE_CONFIG,
  seed: string = DEFAULT_DECIDE_SEED
): BayesianDecision => {
  const eligible = arms.filter(
    (arm) => !arm.requiresReview && arm.impressions >= 0
  );

  if (eligible.length < 2) {
    return { kind: "continue", leaderPBest: 0, leaderVariantId: null };
  }

  const samples = Math.max(1, Math.trunc(config.samples));
  const rng = seededRng(seed);
  const wins = eligible.map(() => 0);

  for (let sample = 0; sample < samples; sample += 1) {
    const draws = eligible.map((arm) => {
      const conversions = Math.max(0, arm.conversions);
      const impressions = Math.max(conversions, arm.impressions);

      return randBeta(1 + conversions, 1 + (impressions - conversions), rng);
    });

    const bestIndex = draws.indexOf(Math.max(...draws));

    wins[bestIndex] = (wins[bestIndex] ?? 0) + 1;
  }

  const pBests = wins.map((winCount) => winCount / samples);

  let leaderIndex = 0;

  for (let index = 1; index < pBests.length; index += 1) {
    if ((pBests[index] ?? 0) > (pBests[leaderIndex] ?? 0)) {
      leaderIndex = index;
    }
  }

  const leader = eligible[leaderIndex];
  const leaderPBest = pBests[leaderIndex] ?? 0;
  const leaderVariantId = leader?.variantId ?? null;

  const allSampled = eligible.every(
    (arm) => arm.impressions >= config.minImpressions
  );

  if (
    allSampled &&
    leader !== undefined &&
    !leader.requiresReview &&
    leaderPBest >= config.pBestThreshold
  ) {
    return {
      kind: "winner",
      pBest: leaderPBest,
      variantId: leader.variantId,
    };
  }

  if (ageMs >= config.maxAgeMs) {
    return { kind: "inconclusive" };
  }

  return { kind: "continue", leaderPBest, leaderVariantId };
};

export interface CircuitBreakerInput {
  readonly clsDeltaMs: number;
  readonly consoleErrorCount: number;
  readonly controlConversions: number;
  readonly controlImpressions: number;
  readonly minSampleForRateDrop: number;
  readonly mobileOverflowPx: number;
  readonly variantConversions: number;
  readonly variantImpressions: number;
}

export const CircuitBreakerInputSchema = Schema.Struct({
  clsDeltaMs: Schema.Finite,
  consoleErrorCount: Schema.Int,
  controlConversions: Schema.Finite,
  controlImpressions: Schema.Finite,
  minSampleForRateDrop: Schema.Finite,
  mobileOverflowPx: Schema.Int,
  variantConversions: Schema.Finite,
  variantImpressions: Schema.Finite,
});

export interface CircuitBreakerDecision {
  readonly reason:
    | "console_error"
    | "mobile_overflow"
    | "cls_regression"
    | "conversion_crash"
    | "healthy";
  readonly tripped: boolean;
}

export const evaluateCircuitBreaker = (
  input: CircuitBreakerInput
): CircuitBreakerDecision => {
  if (input.consoleErrorCount > 0) {
    return { reason: "console_error", tripped: true };
  }

  if (input.mobileOverflowPx > 0) {
    return { reason: "mobile_overflow", tripped: true };
  }

  if (input.clsDeltaMs > 0) {
    return { reason: "cls_regression", tripped: true };
  }

  const controlRate =
    input.controlImpressions > 0
      ? input.controlConversions / input.controlImpressions
      : 0;

  const variantRate =
    input.variantImpressions > 0
      ? input.variantConversions / input.variantImpressions
      : 0;

  if (
    input.controlImpressions >= input.minSampleForRateDrop &&
    input.variantImpressions >= input.minSampleForRateDrop &&
    controlRate > 0 &&
    variantRate < controlRate * 0.5
  ) {
    return { reason: "conversion_crash", tripped: true };
  }

  return { reason: "healthy", tripped: false };
};

export interface CandidateVariantDraft {
  readonly changes: readonly VariantChange[];
  readonly claimSafetyFlags: readonly ClaimSafetyFlag[];
  readonly claimsGrounded: boolean;
  readonly clsDeltaMs: number;
  readonly consoleErrorCount: number;
  readonly copy: string;
  readonly mobileOverflowPx: number;
  readonly name: string;
}

const normalizeTerm = (value: string): string => value.trim().toLowerCase();

export const validateCandidateVariant = (
  draft: CandidateVariantDraft,
  forbiddenWords: readonly string[],
  forbiddenClaims: readonly string[]
): SafetyConstitutionResult => {
  const violations = new Set<string>();

  for (const change of draft.changes) {
    const innerHtml = change.innerHtml ?? "";

    const isContentChange =
      change.changeType === "text" || change.changeType === "html";

    if (isContentChange && innerHtml.trim().length === 0) {
      violations.add("empty-inner-html");
    }
  }

  const constitution = evaluateSafetyConstitution({
    claimSafetyFlags: draft.claimSafetyFlags,
    claimsGrounded: draft.claimsGrounded,
    clsDeltaMs: draft.clsDeltaMs,
    consoleErrorCount: draft.consoleErrorCount,
    mobileOverflowPx: draft.mobileOverflowPx,
  });

  for (const violation of constitution.violations) {
    violations.add(violation);
  }

  const banned = [...forbiddenWords, ...forbiddenClaims].flatMap((term) => {
    const normalized = normalizeTerm(term);

    return normalized.length > 0 ? [normalized] : [];
  });

  const texts = [
    draft.copy,
    ...draft.changes.map((change) => change.innerHtml ?? ""),
  ].map(normalizeTerm);

  const mentionsBanned = banned.some((term) =>
    texts.some((text) => text.includes(term))
  );

  if (mentionsBanned) {
    violations.add("forbidden-brand-term");
  }

  const found = [...violations];

  return { passed: found.length === 0, violations: found };
};
