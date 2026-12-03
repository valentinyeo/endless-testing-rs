import { Cause, Effect, Schema } from "effect";
import { HtmlHydrate } from "effect/ui/html";

import { PlanPage } from "./component.js";
import { PlanHandoff, planHandoffId, planRootId } from "./model.js";

const decodeHandoff = Schema.decodeEffect(Schema.fromJsonString(PlanHandoff));

export const hydratePlan = (page: Document) =>
  Effect.suspend(() => {
    const container = page.querySelector<HTMLDivElement>(`#${planRootId}`);
    const payload = page.querySelector(`#${planHandoffId}`);

    if (container === null || payload === null) {
      return Effect.void;
    }

    return decodeHandoff(payload.textContent ?? "").pipe(
      Effect.flatMap(({ props, state }) =>
        Effect.gen(function* adoptPlan() {
          const root = yield* HtmlHydrate.hydrateEffect(
            PlanPage,
            props,
            container,
            state
          );

          yield* root.adopted;
          container.dataset.hydrated = "true";

          return yield* Effect.never;
        })
      )
    );
  }).pipe(
    Effect.scoped,
    Effect.tapCause((cause) => {
      if (Cause.hasInterruptsOnly(cause)) {
        return Effect.void;
      }

      if (Cause.hasFails(cause)) {
        return Effect.logError("Plan hydration failed: invalid handoff");
      }

      return Effect.logError("Plan hydration failed", cause);
    }),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.void
    )
  );
