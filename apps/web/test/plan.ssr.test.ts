import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  PlanHandoff,
  planHandoffId,
  planRootId,
} from "../src/client/plan/model.js";
import { priceLabel } from "../src/features/plan/copy.js";
import { renderPlanDocument } from "../src/server/plan-page.js";
import { planProps } from "../src/server/plan-summary.js";

const assets = {
  entryScript: "/assets/plan-effect-ui.js",
  modulePreloads: [],
  stylesheets: ["/assets/plan-effect-ui.css"],
};

it.effect(
  "the server document renders the plan and hands the browser the same props to hydrate",
  () =>
    Effect.gen(function* serverDocument() {
      const html = yield* renderPlanDocument(assets);

      expect(html).toContain(`<div id="${planRootId}">`);
      expect(html).toContain(priceLabel(planProps, "annual"));
      expect(html).toContain(`src="${assets.entryScript}"`);
      expect(html).toContain(`href="${assets.stylesheets[0]}"`);

      const open = `<script type="application/json" id="${planHandoffId}">`;
      expect(html).toContain(open);
      const start = html.indexOf(open) + open.length;
      const json = html.slice(start, html.indexOf("</script>", start));

      const handoff = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(PlanHandoff)
      )(json);

      expect(handoff.props).toEqual(planProps);
    })
);
