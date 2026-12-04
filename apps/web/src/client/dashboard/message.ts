import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { DashboardStatus, DashboardView } from "./model.js";

export const Message = UiSchema.TaggedEnum({
  ChangedSetupUrl: { url: Schema.String },
  OpenedTest: { testId: Schema.String },
  PromotedWinner: { testId: Schema.String },
  SelectedView: { view: DashboardView },
  SetStatus: { status: DashboardStatus },
  StoppedTest: { testId: Schema.String },
  ToggledPause: {},
});
