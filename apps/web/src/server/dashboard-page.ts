import { Effect, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";

import { DashboardPage } from "../client/dashboard/component.js";
import {
  DashboardHandoff,
  dashboardHandoffId,
  dashboardRootId,
} from "../client/dashboard/model.js";
import type { DashboardPropsValue } from "../client/dashboard/model.js";
import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";

export const dashboardProps: DashboardPropsValue = {
  experiments: [
    {
      bakeDiff: [
        "- <h1>Simple pricing for growing teams.</h1>",
        "+ <h1>Pricing that pays for itself.</h1>",
      ].join("\n"),
      confidencePct: 97,
      id: "pricing-headline",
      liftLabel: "+18.6%",
      originalCopy: "Simple pricing for growing teams.",
      originalRate: 8.4,
      path: "/pricing",
      status: "winner",
      title: "Pricing headline",
      variantCopy: "Pricing that pays for itself.",
      variantRate: 10,
      visitors: 12_480,
    },
    {
      bakeDiff: [
        "- <button>Start the free trial</button>",
        "+ <button>Start testing free</button>",
      ].join("\n"),
      confidencePct: 88,
      id: "trial-button-verb",
      liftLabel: "+6.2%",
      originalCopy: "Start the free trial",
      originalRate: 11.2,
      path: "/",
      status: "testing",
      title: "Trial button verb",
      variantCopy: "Start testing free",
      variantRate: 11.9,
      visitors: 6420,
    },
    {
      bakeDiff: [
        "- <h2>Frequently asked questions</h2>",
        "+ <h2>Questions, answered</h2>",
      ].join("\n"),
      confidencePct: 64,
      id: "faq-heading",
      liftLabel: "+1.9%",
      originalCopy: "Frequently asked questions",
      originalRate: 4.1,
      path: "/docs",
      status: "stopped",
      title: "FAQ heading",
      variantCopy: "Questions, answered",
      variantRate: 4.2,
      visitors: 2980,
    },
  ],
  headlineLift: "+18.6%",
  initialStatus: "healthy",
  siteHost: "shop.example.com",
  snippetHost: "api.endlesstesting.ai",
  weeklyVisitors: 18_420,
};

export const dashboardCanonicalUrl = "https://endlesstesting.ai/app";

export const renderDashboardDocument = Effect.fn(
  "website.renderDashboardDocument"
)(function* renderDashboardDocument(
  assets: typeof EffectUiAssets.Type,
  props: DashboardPropsValue = dashboardProps
) {
  const rendered = yield* HtmlServer.renderToHtml(DashboardPage, props);

  const handoff = yield* Schema.encodeEffect(DashboardHandoff)({
    props,
    state: rendered.state,
  });

  return renderDocument({
    assets,
    canonical: dashboardCanonicalUrl,
    description: `Calm conversion testing for ${props.siteHost}.`,
    handoff: `<script type="application/json" id="${dashboardHandoffId}">${HtmlServer.serializeState(handoff)}</script>`,
    html: `<div id="${dashboardRootId}">${rendered.html}</div>`,
    title: "Endless Testing dashboard",
  });
});
