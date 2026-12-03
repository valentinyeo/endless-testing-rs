import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { PlanPage } from "../src/client/plan/component.js";
import { billingNote, priceLabel } from "../src/features/plan/copy.js";
import { planProps } from "../src/server/plan-summary.js";

const annual = HtmlLocator.role("button", { name: "Annual" });

const monthly = HtmlLocator.role("button", { name: "Monthly" });

it.effect(
  "the plan opens on annual billing and switching to monthly swaps the price and drops the saving",
  () =>
    Effect.gen(function* billingToggle() {
      const scene = yield* HtmlScene.make(PlanPage, planProps);

      scene
        .expect(HtmlLocator.role("heading", { name: planProps.name }))
        .toExist();
      scene.expect(annual).toHaveAttribute("aria-pressed", "true");
      scene.expect(monthly).toHaveAttribute("aria-pressed", "false");
      scene.expect(Locator.text(priceLabel(planProps, "annual"))).toExist();
      scene.expect(Locator.text(billingNote(planProps, "annual"))).toExist();

      scene.click(monthly);
      scene.expect(monthly).toHaveAttribute("aria-pressed", "true");
      scene.expect(annual).toHaveAttribute("aria-pressed", "false");
      scene.expect(Locator.text(priceLabel(planProps, "monthly"))).toExist();
      scene.expect(Locator.text(billingNote(planProps, "monthly"))).toExist();
      scene.expect(Locator.text(billingNote(planProps, "annual"))).toBeAbsent();
      scene.expectNone();
    })
);

it.effect("the trial call to action opens the dashboard", () =>
  Effect.gen(function* trialLink() {
    const scene = yield* HtmlScene.make(PlanPage, planProps);

    scene
      .expect(HtmlLocator.role("link", { name: "Start the free trial" }))
      .toHaveAttribute("href", planProps.dashboardUrl);
  })
);
