import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Story } from "effect/ui/testing";

import { PlanPage } from "../src/client/plan/component.js";
import { Message } from "../src/client/plan/message.js";
import { Billing, initialModel } from "../src/client/plan/model.js";
import { planProps } from "../src/server/plan-summary.js";

it.effect.prop(
  "the billing period is the last one the visitor chose, and annual until they choose",
  { choices: Schema.Array(Billing) },
  ({ choices }) =>
    Effect.gen(function* lastChoiceWins() {
      const story = yield* Story.make(PlanPage, planProps);
      expect(story.model).toEqual(initialModel);

      for (const billing of choices) {
        story.send(Message.ChoseBilling({ billing }));
      }

      expect(story.model.billing).toBe(choices.at(-1) ?? initialModel.billing);
      story.expectNone();
    })
);
