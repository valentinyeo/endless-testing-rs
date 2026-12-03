import { Effect, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";

import { PlanPage } from "../client/plan/component.js";
import {
  PlanHandoff,
  planHandoffId,
  planRootId,
} from "../client/plan/model.js";
import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";
import { planProps } from "./plan-summary.js";

export const planCanonicalUrl = "https://endlesstesting.ai/";

export const renderPlanDocument = Effect.fn("website.renderPlanDocument")(
  function* renderPlanDocument(assets: typeof EffectUiAssets.Type) {
    const rendered = yield* HtmlServer.renderToHtml(PlanPage, planProps);

    const handoff = yield* Schema.encodeEffect(PlanHandoff)({
      props: planProps,
      state: rendered.state,
    });

    return renderDocument({
      assets,
      canonical: planCanonicalUrl,
      description: planProps.summary,
      handoff: `<script type="application/json" id="${planHandoffId}">${HtmlServer.serializeState(handoff)}</script>`,
      html: `<div id="${planRootId}">${rendered.html}</div>`,
      title: planProps.name,
    });
  }
);
