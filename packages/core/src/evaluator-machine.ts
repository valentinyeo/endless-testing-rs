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

import {
  CircuitBreakerInputSchema,
  DecideArmSchema,
  DEFAULT_DECIDE_CONFIG,
  decideBayesianTest,
  evaluateCircuitBreaker,
} from "./autonomous-engine.js";
import type { DecideArm } from "./autonomous-engine.js";
import type { EndlessCapabilityError } from "./endless-errors.js";

export type EvaluatorOutcome = Data.TaggedEnum<{
  Promoted: { readonly pBest: number; readonly variantId: string };
  CircuitBroken: { readonly reason: string; readonly variantId: string };
  Inconclusive: { readonly reason: "max_age_reached" };
  Continued: { readonly leaderPBest: number };
  Failed: { readonly cause: Cause.Cause<EndlessCapabilityError> };
}>;

export const evaluatorOutcome = Data.taggedEnum<EvaluatorOutcome>();

export const EvaluatorInputSchema = Schema.Struct({
  ageMs: Schema.Finite,
  arms: Schema.Array(DecideArmSchema),
  breaker: CircuitBreakerInputSchema,
  domainId: Schema.NonEmptyString,
  killSwitchActive: Schema.Boolean,
  testId: Schema.NonEmptyString,
});

export type EvaluatorInput = typeof EvaluatorInputSchema.Type;

interface EvaluatorContext {
  readonly input: EvaluatorInput;
  readonly outcome: EvaluatorOutcome | undefined;
}

const breakerVariantId = (arms: readonly DecideArm[]): string => {
  const variant = arms.find((arm) => !arm.isControl);

  return variant?.variantId ?? "";
};

const decide = (input: EvaluatorInput): EvaluatorOutcome => {
  const breaker = evaluateCircuitBreaker(input.breaker);

  if (breaker.tripped) {
    return evaluatorOutcome.CircuitBroken({
      reason: breaker.reason,
      variantId: breakerVariantId(input.arms),
    });
  }

  const decision = decideBayesianTest(
    input.arms,
    input.ageMs,
    DEFAULT_DECIDE_CONFIG,
    `${input.domainId}:${input.testId}`
  );

  if (decision.kind === "winner") {
    return evaluatorOutcome.Promoted({
      pBest: decision.pBest,
      variantId: decision.variantId,
    });
  }

  if (decision.kind === "inconclusive") {
    return evaluatorOutcome.Inconclusive({ reason: "max_age_reached" });
  }

  return evaluatorOutcome.Continued({ leaderPBest: decision.leaderPBest });
};

const evaluateStep = createEffectLogic({
  effect: ({ input }) => Effect.sync(() => decide(input)),
  schemas: { input: EvaluatorInputSchema },
});

export const autonomousEvaluatorMachine = setupEffect({
  actors: { evaluateStep },
  schemas: {
    context: types<EvaluatorContext>(),
    input: EvaluatorInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({ input, outcome: undefined }),
  initial: "checking",
  output: ({ context }) => context.outcome,
  states: {
    checking: {
      always: ({ context }) => {
        if (context.input.killSwitchActive) {
          return {
            context: {
              input: context.input,
              outcome: evaluatorOutcome.CircuitBroken({
                reason: "kill_switch",
                variantId: breakerVariantId(context.input.arms),
              }),
            },
            target: "circuitBroken",
          };
        }

        return { target: "evaluating" };
      },
    },
    circuitBroken: { type: "final" },
    continued: { type: "final" },
    evaluating: {
      invoke: {
        input: ({ context }) => context.input,
        onDone: ({ context, event }) =>
          evaluatorOutcome.$match(event.output, {
            Promoted: (value) => ({
              context: {
                input: context.input,
                outcome: evaluatorOutcome.Promoted(value),
              },
              target: "promoted",
            }),
            CircuitBroken: (value) => ({
              context: {
                input: context.input,
                outcome: evaluatorOutcome.CircuitBroken(value),
              },
              target: "circuitBroken",
            }),
            Inconclusive: () => ({
              context: {
                input: context.input,
                outcome: evaluatorOutcome.Inconclusive({
                  reason: "max_age_reached",
                }),
              },
              target: "inconclusive",
            }),
            Continued: (value) => ({
              context: {
                input: context.input,
                outcome: evaluatorOutcome.Continued(value),
              },
              target: "continued",
            }),
            Failed: (value) => ({
              context: {
                input: context.input,
                outcome: evaluatorOutcome.Failed(value),
              },
              target: "failed",
            }),
          }),
        onError: {
          context: ({ context, event }) => ({
            input: context.input,
            outcome: evaluatorOutcome.Failed({ cause: event.error.cause }),
          }),
          target: "failed",
        },
        src: "evaluateStep",
      },
    },
    failed: { type: "final" },
    inconclusive: { type: "final" },
    promoted: { type: "final" },
  },
});

export const runAutonomousEvaluator = Effect.fn("runAutonomousEvaluator")(
  function* runAutonomousEvaluator(input: EvaluatorInput) {
    const actor = yield* createEffectActor(autonomousEvaluatorMachine, {
      input,
    });

    yield* watchActor("autonomousEvaluatorMachine", actor);
    // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- A machine-level error or an early stop is a programming error here: the domain outcome travels through the final states, not the actor. A machine's ErrorFrom is unknown by design (statelyai/xstate#5725), so the unknown-error diagnostic is off for this one call and orDie closes it.
    const outcome = yield* join(actor).pipe(Effect.orDie);

    if (outcome === undefined) {
      return yield* Effect.die(
        new Error("autonomousEvaluatorMachine completed without an outcome")
      );
    }

    return yield* evaluatorOutcome.$match(outcome, {
      Promoted: () => Effect.succeed(outcome),
      CircuitBroken: () => Effect.succeed(outcome),
      Inconclusive: () => Effect.succeed(outcome),
      Continued: () => Effect.succeed(outcome),
      Failed: ({ cause }) => Effect.failCause(cause),
    });
  },
  Effect.scoped
);
