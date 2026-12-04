import { Schema } from "effect";

import { effectUiHandoff } from "../effect-ui-handoff.js";

export const DashboardView = Schema.Literals(["overview", "detail", "setup"]);

export type DashboardViewValue = typeof DashboardView.Type;

export const DashboardStatus = Schema.Literals([
  "empty",
  "loading",
  "healthy",
  "winner_ready",
  "paused",
  "error",
  "kill_switched",
]);

export type DashboardStatusValue = typeof DashboardStatus.Type;

export const ExperimentStatus = Schema.Literals([
  "winner",
  "testing",
  "stopped",
]);

export type ExperimentStatusValue = typeof ExperimentStatus.Type;

export const ExperimentSummary = Schema.Struct({
  bakeDiff: Schema.String,
  confidencePct: Schema.Int,
  id: Schema.String,
  liftLabel: Schema.String,
  originalCopy: Schema.String,
  originalRate: Schema.Finite,
  path: Schema.String,
  status: ExperimentStatus,
  title: Schema.String,
  variantCopy: Schema.String,
  variantRate: Schema.Finite,
  visitors: Schema.Int,
});

export type ExperimentSummaryValue = typeof ExperimentSummary.Type;

export const DashboardProps = Schema.Struct({
  experiments: Schema.Array(ExperimentSummary),
  headlineLift: Schema.String,
  initialNotice: Schema.optionalKey(Schema.String),
  initialStatus: DashboardStatus,
  siteHost: Schema.String,
  snippetHost: Schema.String,
  weeklyVisitors: Schema.Int,
});

export type DashboardPropsValue = typeof DashboardProps.Type;

export const DashboardModel = Schema.Struct({
  actionNotice: Schema.String,
  activeView: DashboardView,
  selectedTestId: Schema.String,
  setupUrl: Schema.String,
  status: DashboardStatus,
});

export type DashboardModelValue = typeof DashboardModel.Type;

export const initialDashboardModel = (
  props: DashboardPropsValue
): DashboardModelValue => ({
  actionNotice: props.initialNotice ?? "",
  activeView: "overview",
  selectedTestId: props.experiments.at(0)?.id ?? "",
  setupUrl: `https://${props.siteHost}`,
  status: props.initialStatus,
});

export const dashboardRootId = "dashboard-effect-ui";

export const dashboardHandoffId = "dashboard-effect-ui-handoff";

export const DashboardHandoff = effectUiHandoff(DashboardProps);
