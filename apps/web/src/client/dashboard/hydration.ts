import { Cause, Effect, Schema } from "effect";
import { HtmlHydrate } from "effect/ui/html";

import { DashboardPage } from "./component.js";
import {
  DashboardHandoff,
  dashboardHandoffId,
  dashboardRootId,
} from "./model.js";

const decodeHandoff = Schema.decodeEffect(
  Schema.fromJsonString(DashboardHandoff)
);

export const hydrateDashboard = (page: Document) =>
  Effect.suspend(() => {
    const container = page.querySelector<HTMLDivElement>(`#${dashboardRootId}`);
    const payload = page.querySelector(`#${dashboardHandoffId}`);

    if (container === null || payload === null) {
      return Effect.void;
    }

    return decodeHandoff(payload.textContent ?? "").pipe(
      Effect.flatMap(({ props, state }) =>
        Effect.gen(function* adoptDashboard() {
          const root = yield* HtmlHydrate.hydrateEffect(
            DashboardPage,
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
        return Effect.logError("Dashboard hydration failed: invalid handoff");
      }

      return Effect.logError("Dashboard hydration failed", cause);
    }),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.void
    )
  );
