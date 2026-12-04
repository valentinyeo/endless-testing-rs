import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { DashboardPage } from "../src/client/dashboard/component.js";
import { dashboardProps } from "../src/server/dashboard-page.js";

const overview = HtmlLocator.role("button", { name: "Overview" });

const pricingHeadline = HtmlLocator.role("button", {
  name: "Open Pricing headline",
});

it.effect(
  "the dashboard opens a test, keeps a winner, pauses, and shows the install snippet",
  () =>
    Effect.gen(function* dashboardScene() {
      const scene = yield* HtmlScene.make(DashboardPage, dashboardProps);

      scene.expect(HtmlLocator.role("heading", { name: "Overview" })).toExist();
      scene
        .expect(Locator.text("18,420 weekly visitors on shop.example.com"))
        .toExist();

      scene.click(pricingHeadline);
      scene
        .expect(HtmlLocator.role("heading", { name: "Active Test" }))
        .toExist();
      scene
        .expect(
          Locator.text("Safety constitution active · Kill switch live")
        )
        .toExist();
      scene.expect(Locator.text("Code diff and Bayesian proof")).toExist();

      scene.click(
        HtmlLocator.role("button", { name: "Keep winner permanently" })
      );
      scene.expect(Locator.text("Kept the winner")).toExist();

      scene.click(HtmlLocator.role("button", { name: "Back to overview" }));
      scene.expect(overview).toExist();
      scene.expect(HtmlLocator.role("heading", { name: "Overview" })).toExist();

      scene.click(HtmlLocator.role("button", { name: "Pause testing" }));
      scene
        .expect(HtmlLocator.role("button", { name: "Resume testing" }))
        .toExist();
      scene
        .expect(
          Locator.text("Testing is paused. Visitors see your original copy.")
        )
        .toExist();

      scene.click(HtmlLocator.role("button", { name: "Add Site" }));
      scene.expect(HtmlLocator.role("heading", { name: "Add Site" })).toExist();
      scene
        .expect(HtmlLocator.role("button", { name: "Register site" }))
        .toExist();
      scene.expect(Locator.text("api.endlesstesting.ai/api/sdk.js")).toExist();

      scene.type(HtmlLocator.label("Site URL"), "https://shop.example.com");
      scene
        .expect(HtmlLocator.label("Site URL"))
        .toHaveValue("https://shop.example.com");

      scene.expectNone();
    })
);
