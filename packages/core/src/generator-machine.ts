import { watchActor } from "@endless-testing/capability/actor-watch";
import {
  createEffectActor,
  createEffectLogic,
  join,
  setupEffect,
} from "@xstate/effect";
import { Data, Effect, Schema } from "effect";
import type { Cause } from "effect";
import { types } from "xstate";

import { AiProvider } from "./ai-provider.js";
import { validateCandidateVariant } from "./autonomous-engine.js";
import type { CandidateVariantDraft } from "./autonomous-engine.js";
import { SubscriptionStatusSchema, evaluateEntitlement } from "./domain.js";
import type { EndlessCapabilityError } from "./endless-errors.js";

export type GeneratorOutcome = Data.TaggedEnum<{
  Ready: {
    readonly approvedDrafts: readonly CandidateVariantDraft[];
    readonly estCostUsd: number;
    readonly model: string;
  };
  BlockedUnpaid: { readonly reason: "unpaid" };
  BlockedBudgetCap: {
    readonly monthlyCapUsd: number;
    readonly spentUsd: number;
  };
  RejectedSafety: { readonly violations: readonly string[] };
  Failed: { readonly cause: Cause.Cause<EndlessCapabilityError> };
}>;

export const generatorOutcome = Data.taggedEnum<GeneratorOutcome>();

export const GeneratorInputSchema = Schema.Struct({
  adminAllowlist: Schema.Array(Schema.String),
  allowedClaims: Schema.Array(Schema.String),
  brandName: Schema.NonEmptyString,
  compedPatterns: Schema.Array(Schema.String),
  domainId: Schema.NonEmptyString,
  email: Schema.String,
  forbiddenClaims: Schema.Array(Schema.String),
  forbiddenWords: Schema.Array(Schema.String),
  monthlyCapUsd: Schema.Finite,
  monthlySpendUsd: Schema.Finite,
  pageHtml: Schema.String,
  subscriptionStatus: Schema.NullOr(SubscriptionStatusSchema),
  url: Schema.NonEmptyString,
});

export type GeneratorInput = typeof GeneratorInputSchema.Type;

interface GeneratorContext {
  readonly input: GeneratorInput;
  readonly outcome: GeneratorOutcome | undefined;
}

interface DraftVerdict {
  readonly approvedDrafts: readonly CandidateVariantDraft[];
  readonly violations: readonly string[];
}

const judgeDrafts = (
  drafts: readonly CandidateVariantDraft[],
  forbiddenWords: readonly string[],
  forbiddenClaims: readonly string[]
): DraftVerdict => {
  const approvedDrafts: CandidateVariantDraft[] = [];
  const violations = new Set<string>();

  for (const draft of drafts) {
    const result = validateCandidateVariant(
      draft,
      forbiddenWords,
      forbiddenClaims
    );

    if (result.passed) {
      approvedDrafts.push(draft);
    } else {
      for (const violation of result.violations) {
        violations.add(violation);
      }
    }
  }

  return { approvedDrafts, violations: [...violations] };
};

const invokeAiGenerator = createEffectLogic({
  effect: ({ input }) =>
    AiProvider.use((provider) =>
      provider.generateVariants({
        allowedClaims: input.allowedClaims,
        brandName: input.brandName,
        domainId: input.domainId,
        forbiddenClaims: input.forbiddenClaims,
        forbiddenWords: input.forbiddenWords,
        pageHtml: input.pageHtml,
        url: input.url,
      })
    ),
  schemas: { input: GeneratorInputSchema },
});

export const variantGeneratorMachine = setupEffect({
  actors: { invokeAiGenerator },
  schemas: {
    context: types<GeneratorContext>(),
    input: GeneratorInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({ input, outcome: undefined }),
  initial: "checkingGates",
  output: ({ context }) => context.outcome,
  states: {
    blockedBudgetCap: { type: "final" },
    blockedUnpaid: { type: "final" },
    checkingGates: {
      always: ({ context }) => {
        const entitlement = evaluateEntitlement({
          adminAllowlist: context.input.adminAllowlist,
          compedPatterns: context.input.compedPatterns,
          email: context.input.email,
          subscriptionStatus: context.input.subscriptionStatus,
        });

        if (!entitlement.allowed) {
          return {
            context: {
              input: context.input,
              outcome: generatorOutcome.BlockedUnpaid({ reason: "unpaid" }),
            },
            target: "blockedUnpaid",
          };
        }

        if (context.input.monthlySpendUsd >= context.input.monthlyCapUsd) {
          return {
            context: {
              input: context.input,
              outcome: generatorOutcome.BlockedBudgetCap({
                monthlyCapUsd: context.input.monthlyCapUsd,
                spentUsd: context.input.monthlySpendUsd,
              }),
            },
            target: "blockedBudgetCap",
          };
        }

        return { target: "generating" };
      },
    },
    failed: { type: "final" },
    generating: {
      invoke: {
        input: ({ context }) => context.input,
        onDone: ({ context, event }) => {
          const verdict = judgeDrafts(
            event.output.drafts,
            context.input.forbiddenWords,
            context.input.forbiddenClaims
          );

          if (verdict.approvedDrafts.length > 0) {
            return {
              context: {
                input: context.input,
                outcome: generatorOutcome.Ready({
                  approvedDrafts: verdict.approvedDrafts,
                  estCostUsd: event.output.estCostUsd,
                  model: event.output.model,
                }),
              },
              target: "ready",
            };
          }

          return {
            context: {
              input: context.input,
              outcome: generatorOutcome.RejectedSafety({
                violations: verdict.violations,
              }),
            },
            target: "rejectedSafety",
          };
        },
        onError: {
          context: ({ context, event }) => ({
            input: context.input,
            outcome: generatorOutcome.Failed({ cause: event.error.cause }),
          }),
          target: "failed",
        },
        src: "invokeAiGenerator",
      },
    },
    ready: { type: "final" },
    rejectedSafety: { type: "final" },
  },
});

export const runVariantGenerator = Effect.fn("runVariantGenerator")(
  function* runVariantGenerator(input: GeneratorInput) {
    const actor = yield* createEffectActor(variantGeneratorMachine, { input });

    yield* watchActor("variantGeneratorMachine", actor);
    // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- A machine-level error or an early stop is a programming error here: the AI failure travels through the `failed` state, not the actor. A machine's ErrorFrom is unknown by design (statelyai/xstate#5725), so the unknown-error diagnostic is off for this one call and orDie closes it.
    const outcome = yield* join(actor).pipe(Effect.orDie);

    if (outcome === undefined) {
      return yield* Effect.die(
        new Error("variantGeneratorMachine completed without an outcome")
      );
    }

    return yield* generatorOutcome.$match(outcome, {
      Ready: () => Effect.succeed(outcome),
      BlockedUnpaid: () => Effect.succeed(outcome),
      BlockedBudgetCap: () => Effect.succeed(outcome),
      RejectedSafety: () => Effect.succeed(outcome),
      Failed: ({ cause }) => Effect.failCause(cause),
    });
  },
  Effect.scoped
);
