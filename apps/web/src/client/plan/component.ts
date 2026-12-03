import { Html } from "effect/ui/html";

import { view } from "../../features/plan/view.js";
import { Message } from "./message.js";
import { initialModel, Model, PlanProps } from "./model.js";

export const PlanPage = Html.component({
  name: "PlanPage",
  props: PlanProps,
  model: Model,
  message: Message,
}).make({
  init: () => initialModel,
  update: {
    ChoseBilling: ($, { billing }) => $.evolve({ billing }),
  },
  view: (h, model) => view(h, h.props, model),
});
