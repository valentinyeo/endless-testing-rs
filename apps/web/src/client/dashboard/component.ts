import { Html } from "effect/ui/html";

import { view } from "../../features/dashboard/view.js";
import { Message } from "./message.js";
import {
  DashboardModel,
  DashboardProps,
  initialDashboardModel,
} from "./model.js";

export const DashboardPage = Html.component({
  name: "DashboardPage",
  props: DashboardProps,
  model: DashboardModel,
  message: Message,
}).make({
  init: ($) => initialDashboardModel($.props),
  update: {
    ChangedSetupUrl: ($, { url }) => $.evolve({ setupUrl: url }),
    OpenedTest: ($, { testId }) =>
      $.evolve({ activeView: "detail", selectedTestId: testId }),
    PromotedWinner: ($, { testId }) =>
      $.evolve({
        actionNotice: `Kept the winner for ${testId}. It now serves to every visitor.`,
        status: "winner_ready",
      }),
    SelectedView: ($, { view: activeView }) => $.evolve({ activeView }),
    SetStatus: ($, { status }) => $.evolve({ status }),
    StoppedTest: ($, { testId }) =>
      $.evolve({
        actionNotice: `Stopped ${testId}. Every visitor sees your original copy again.`,
        status: "paused",
      }),
    ToggledPause: ($) =>
      $.evolve({
        actionNotice:
          $.model.status === "paused"
            ? "Testing resumed. New visitors join the experiment."
            : "Testing paused. Every visitor sees your original copy.",
        status: $.model.status === "paused" ? "healthy" : "paused",
      }),
  },
  view: (h, model) => view(h, h.props, model),
});
