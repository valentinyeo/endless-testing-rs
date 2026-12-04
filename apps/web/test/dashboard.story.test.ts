import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Story } from "effect/ui/testing";

import { DashboardPage } from "../src/client/dashboard/component.js";
import { Message } from "../src/client/dashboard/message.js";
import {
  DashboardStatus,
  initialDashboardModel,
} from "../src/client/dashboard/model.js";
import { dashboardProps } from "../src/server/dashboard-page.js";

const initialModel = initialDashboardModel(dashboardProps);

it.effect("every dashboard message moves the model as the view expects", () =>
  Effect.gen(function* messageTransitions() {
    const story = yield* Story.make(DashboardPage, dashboardProps);

    expect(story.model).toEqual(initialModel);

    story.send(Message.SelectedView({ view: "detail" }));
    expect(story.model.activeView).toBe("detail");

    story.send(Message.OpenedTest({ testId: "trial-button-verb" }));
    expect(story.model.activeView).toBe("detail");
    expect(story.model.selectedTestId).toBe("trial-button-verb");

    story.send(Message.ToggledPause());
    expect(story.model.status).toBe("paused");

    story.send(Message.ToggledPause());
    expect(story.model.status).toBe("healthy");

    story.send(Message.PromotedWinner({ testId: "trial-button-verb" }));
    expect(story.model.status).toBe("winner_ready");
    expect(story.model.actionNotice).toContain("trial-button-verb");

    story.send(Message.StoppedTest({ testId: "trial-button-verb" }));
    expect(story.model.status).toBe("paused");
    expect(story.model.actionNotice).toContain("Stopped");

    story.send(Message.ChangedSetupUrl({ url: "https://shop.example.com" }));
    expect(story.model.setupUrl).toBe("https://shop.example.com");

    story.send(Message.SelectedView({ view: "setup" }));
    expect(story.model.activeView).toBe("setup");

    story.expectNone();
  })
);

it.effect.prop(
  "the dashboard shows the last status it was set to",
  { choices: Schema.Array(DashboardStatus) },
  ({ choices }) =>
    Effect.gen(function* lastStatusWins() {
      const story = yield* Story.make(DashboardPage, dashboardProps);

      expect(story.model).toEqual(initialModel);

      for (const status of choices) {
        story.send(Message.SetStatus({ status }));
      }

      expect(story.model.status).toBe(choices.at(-1) ?? initialModel.status);
      story.expectNone();
    })
);
