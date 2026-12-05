import { Effect, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";

import { PlanPage } from "../client/plan/component.js";
import {
  PlanHandoff,
  planHandoffId,
  planRootId,
} from "../client/plan/model.js";
import type { PlanPropsValue } from "../client/plan/model.js";
import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";
import { planProps } from "./plan-summary.js";

export const planCanonicalUrl = "https://endlesstesting.ai/";

export const renderPlanDocument = Effect.fn("website.renderPlanDocument")(
  function* renderPlanDocument(
    assets: typeof EffectUiAssets.Type,
    props: PlanPropsValue = planProps
  ) {
    const rendered = yield* HtmlServer.renderToHtml(PlanPage, props);

    const handoff = yield* Schema.encodeEffect(PlanHandoff)({
      props,
      state: rendered.state,
    });

    return renderDocument({
      assets,
      canonical: planCanonicalUrl,
      description: props.summary,
      handoff: `<script type="application/json" id="${planHandoffId}">${HtmlServer.serializeState(handoff)}</script>`,
      html: `<div id="${planRootId}">${rendered.html}</div>`,
      title: props.name,
    });
  }
);
