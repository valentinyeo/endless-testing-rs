import type { Html } from "effect/ui/html";

import { Message } from "../../client/dashboard/message.js";
import type {
  DashboardModelValue,
  DashboardPropsValue,
  DashboardStatusValue,
  DashboardViewValue,
  ExperimentStatusValue,
  ExperimentSummaryValue,
} from "../../client/dashboard/model.js";
import { dashboardStyles } from "./dashboard.styles.js";

type DashboardHtml = Html.H<typeof Message.Type>;

const statusBanners: Record<DashboardStatusValue, string | null> = {
  empty:
    "No tests are running yet. Add your site to start the first experiment.",
  error: "We could not refresh results. Your site is unaffected.",
  healthy: null,
  kill_switched: "Kill switch is on. Every test is serving the original copy.",
  loading: "Loading your latest results.",
  paused: "Testing is paused. Visitors see your original copy.",
  winner_ready: null,
};

const statusLabels: Record<DashboardStatusValue, string> = {
  empty: "No tests",
  error: "Needs attention",
  healthy: "Testing",
  kill_switched: "Kill switch",
  loading: "Loading",
  paused: "Paused",
  winner_ready: "Winner ready",
};

const statusDots: Record<DashboardStatusValue, string> = {
  empty: "bg-rule-strong",
  error: "bg-danger",
  healthy: "bg-positive",
  kill_switched: "bg-danger",
  loading: "bg-warning",
  paused: "bg-warning",
  winner_ready: "bg-positive",
};

const experimentLabels: Record<ExperimentStatusValue, string> = {
  stopped: "Stopped",
  testing: "Testing",
  winner: "Winner",
};

const experimentBadges: Record<ExperimentStatusValue, string> = {
  stopped: dashboardStyles.badgeNeutral,
  testing: dashboardStyles.badgeWarning,
  winner: dashboardStyles.badgePositive,
};

const countLabel = (value: number) => value.toLocaleString("en-US");

const normalizeSetupHost = (value: string): string => {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return "";
  }

  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;

  if (!URL.canParse(candidate)) {
    return trimmed.replaceAll("/", "");
  }

  return new URL(candidate).hostname.toLowerCase();
};

const snippetFor = (props: DashboardPropsValue, model: DashboardModelValue) => {
  const normalized = normalizeSetupHost(model.setupUrl);
  const siteHost = normalized.length > 0 ? normalized : props.siteHost;

  return `<script async src="https://${props.snippetHost}/api/sdk.js" data-site="${siteHost}"></script>`;
};

const hiddenField = (h: DashboardHtml, name: string, value: string) =>
  h.input.attrs({ name, type: "hidden" }).value(value);

const navButton = (
  h: DashboardHtml,
  model: DashboardModelValue,
  target: DashboardViewValue,
  label: string
) =>
  h.button
    .attrs({
      "aria-current": model.activeView === target ? "page" : "false",
      class:
        model.activeView === target
          ? dashboardStyles.navActive
          : dashboardStyles.nav,
      type: "button",
    })
    .on("click", Message.SelectedView({ view: target }))
    .children(label);

const rail = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.aside.class(dashboardStyles.aside).children(
    h.div
      .class("grid gap-1")
      .children(
        h.p.class(dashboardStyles.brand).children("Endless Testing"),
        h.p.class(dashboardStyles.eyebrow).children(props.siteHost)
      ),
    h.nav
      .attrs({ "aria-label": "Dashboard", class: dashboardStyles.navList })
      .children(
        navButton(h, model, "overview", "Overview"),
        navButton(h, model, "detail", "Active Test"),
        navButton(h, model, "setup", "Add Site")
      ),
    h.div.class("flex items-center gap-2").children(
      h.span.attrs({
        "aria-hidden": "true",
        class: `${dashboardStyles.statusDot} ${statusDots[model.status]}`,
      }),
      h.span
        .class("text-xs text-muted-foreground")
        .children(statusLabels[model.status])
    ),
    h.div
      .class(dashboardStyles.railFooter)
      .children(
        h.a
          .attrs({ class: dashboardStyles.railLink, href: "/" })
          .children("Pricing"),
        h.a
          .attrs({ class: dashboardStyles.railLink, href: "/docs" })
          .children("Docs"),
        h.form
          .attrs({ action: "/auth/logout", method: "post" })
          .children(
            h.button
              .attrs({ class: dashboardStyles.railLink, type: "submit" })
              .children("Sign out")
          )
      )
  );

const pauseButton = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) => {
  const paused = model.status === "paused" || model.status === "kill_switched";

  return h.form
    .attrs({ action: "/app/actions/pause", method: "post" })
    .children(
      hiddenField(h, "site", props.siteHost),
      hiddenField(h, "paused", paused ? "false" : "true"),
      h.button
        .attrs({ class: dashboardStyles.secondary, type: "submit" })
        .on("click", Message.ToggledPause())
        .children(paused ? "Resume testing" : "Pause testing")
    );
};

const actionNotice = (h: DashboardHtml, model: DashboardModelValue) => {
  if (model.actionNotice === "") {
    return [];
  }

  return [
    h.p
      .attrs({ class: dashboardStyles.actionNotice, role: "status" })
      .children(model.actionNotice),
  ];
};

const statusBanner = (h: DashboardHtml, status: DashboardStatusValue) => {
  const copy = statusBanners[status];

  return copy === null
    ? []
    : [
        h.p
          .attrs({ class: dashboardStyles.banner, role: "status" })
          .children(copy),
      ];
};

const experimentRow = (h: DashboardHtml, experiment: ExperimentSummaryValue) =>
  h.li.key(experiment.id).children(
    h.button
      .attrs({
        "aria-label": `Open ${experiment.title}`,
        class: dashboardStyles.row,
        type: "button",
      })
      .on("click", Message.OpenedTest({ testId: experiment.id }))
      .children(
        h.div.class(dashboardStyles.rowHeader).children(
          h.span.class("text-sm font-medium").children(experiment.title),
          h.span
            .attrs({
              class: `${dashboardStyles.badge} ${experimentBadges[experiment.status]}`,
            })
            .children(experimentLabels[experiment.status])
        ),
        h.div
          .class(dashboardStyles.rowMeta)
          .children(
            h.span.children(experiment.path),
            h.span.children(experiment.liftLabel),
            h.span.children(`${experiment.confidencePct}% confidence`),
            h.span.children(`${countLabel(experiment.visitors)} visitors`)
          )
      )
  );

const overview = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.section
    .class("grid gap-section")
    .children(
      h.header
        .class(dashboardStyles.titleRow)
        .children(
          h.div
            .class("grid gap-1")
            .children(
              h.h1.class(dashboardStyles.title).children("Overview"),
              h.p
                .class(dashboardStyles.eyebrow)
                .children("One job per screen. Quiet by default.")
            ),
          pauseButton(h, props, model)
        ),
      ...statusBanner(h, model.status),
      ...actionNotice(h, model),
      h.section
        .class(dashboardStyles.hero)
        .children(
          h.div
            .class("flex items-end justify-between gap-small")
            .children(
              h.div
                .class("grid gap-tight")
                .children(
                  h.p.class(dashboardStyles.eyebrow).children("Headline lift"),
                  h.p
                    .class(dashboardStyles.metric)
                    .children(props.headlineLift),
                  h.p
                    .class(dashboardStyles.visitor)
                    .children(
                      `${countLabel(props.weeklyVisitors)} weekly visitors on ${props.siteHost}`
                    )
                ),
              h.p
                .class(dashboardStyles.visitor)
                .children(
                  props.weeklyVisitors === 0
                    ? "Waiting for first visitors"
                    : "Live database telemetry"
                )
            )
        ),
      h.section
        .class(dashboardStyles.section)
        .children(
          h.h2.class(dashboardStyles.eyebrow).children("Experiments"),
          h.ul
            .class(dashboardStyles.rows)
            .children(
              props.experiments.map((experiment) =>
                experimentRow(h, experiment)
              )
            )
        )
    );

const comparison = (h: DashboardHtml, experiment: ExperimentSummaryValue) =>
  h.section
    .class(dashboardStyles.comparison)
    .children(
      h.div
        .class(dashboardStyles.comparisonCard)
        .children(
          h.p.class(dashboardStyles.comparisonLabel).children("Before"),
          h.p.class(dashboardStyles.quote).children(experiment.originalCopy),
          h.p
            .class(dashboardStyles.visitor)
            .children(`${experiment.originalRate}% conversion`)
        ),
      h.div
        .class(dashboardStyles.comparisonCard)
        .children(
          h.p.class(dashboardStyles.comparisonLabel).children("After"),
          h.p.class(dashboardStyles.quote).children(experiment.variantCopy),
          h.p
            .class(dashboardStyles.visitor)
            .children(`${experiment.variantRate}% conversion`)
        )
    );

const detail = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) => {
  const selected =
    props.experiments.find(
      (experiment) => experiment.id === model.selectedTestId
    ) ?? props.experiments.at(0);

  if (selected === undefined) {
    return h.section
      .class(dashboardStyles.hero)
      .children(
        h.h1.class(dashboardStyles.title).children("Active Test"),
        h.p.class(dashboardStyles.eyebrow).children("No test is selected yet.")
      );
  }

  return h.section.class(dashboardStyles.detailBody).children(
    h.button
      .attrs({ class: dashboardStyles.back, type: "button" })
      .on("click", Message.SelectedView({ view: "overview" }))
      .children("Back to overview"),
    h.header
      .class(dashboardStyles.detailHeader)
      .children(
        h.h1.class(dashboardStyles.title).children("Active Test"),
        h.p
          .class(dashboardStyles.eyebrow)
          .children(`${selected.title} on ${selected.path}`)
      ),
    comparison(h, selected),
    h.section
      .class(dashboardStyles.section)
      .children(
        h.h2.class(dashboardStyles.eyebrow).children("Conversion rate"),
        h.p
          .class(dashboardStyles.rowMeta)
          .children(
            `${countLabel(selected.visitors)} observed visitors · ${selected.confidencePct}% Bayesian confidence`
          ),
        h.p
          .class(dashboardStyles.rowMeta)
          .children(
            `Original ${selected.originalRate}% · Variant ${selected.variantRate}%`
          )
      ),
    h.p
      .class(dashboardStyles.trust)
      .children("Safety constitution active · Kill switch live"),
    h.div.class("flex flex-wrap gap-2").children(
      h.form.attrs({ action: "/app/actions/promote", method: "post" }).children(
        hiddenField(h, "site", props.siteHost),
        hiddenField(h, "testId", selected.id),
        h.button
          .attrs({ class: dashboardStyles.primary, type: "submit" })
          .on("click", Message.PromotedWinner({ testId: selected.id }))
          .children("Keep winner permanently")
      ),
      h.form.attrs({ action: "/app/actions/stop", method: "post" }).children(
        hiddenField(h, "site", props.siteHost),
        hiddenField(h, "testId", selected.id),
        h.button
          .attrs({ class: dashboardStyles.secondary, type: "submit" })
          .on("click", Message.StoppedTest({ testId: selected.id }))
          .children("Stop test")
      )
    ),
    ...actionNotice(h, model),
    h.details
      .class(dashboardStyles.details)
      .children(
        h.summary
          .class(dashboardStyles.detailsSummary)
          .children("Code diff and Bayesian proof"),
        h.div
          .class(dashboardStyles.detailBody)
          .children(
            h.pre.class(dashboardStyles.snippet).children(selected.bakeDiff),
            h.p
              .class(dashboardStyles.quote)
              .children(
                `Bayesian confidence ${selected.confidencePct}%. ${selected.liftLabel} lift.`
              )
          )
      )
  );
};

const setup = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.section.class("grid gap-section").children(
    h.header
      .class(dashboardStyles.detailHeader)
      .children(
        h.h1.class(dashboardStyles.title).children("Add Site"),
        h.p
          .class(dashboardStyles.eyebrow)
          .children("One script. Sticky allocations at the edge.")
      ),
    ...actionNotice(h, model),
    h.form
      .attrs({
        action: "/app/actions/site",
        class: "grid gap-small",
        method: "post",
      })
      .children(
        h.div.class("grid gap-1").children(
          h.label
            .attrs({ class: "text-sm font-medium", for: "setup-url" })
            .children("Site URL"),
          h.input
            .attrs({
              class: dashboardStyles.input,
              id: "setup-url",
              name: "site-url",
              type: "url",
            })
            .value(model.setupUrl)
            .on("input", ({ value }) => Message.ChangedSetupUrl({ url: value }))
        ),
        h.button
          .attrs({ class: dashboardStyles.primary, type: "submit" })
          .children("Register site")
      ),
    h.section
      .class(dashboardStyles.section)
      .children(
        h.h2.class(dashboardStyles.eyebrow).children("Install"),
        h.pre.class(dashboardStyles.snippet).children(snippetFor(props, model))
      )
  );

const body = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) => {
  if (model.activeView === "detail") {
    return detail(h, props, model);
  }

  if (model.activeView === "setup") {
    return setup(h, props, model);
  }

  return overview(h, props, model);
};

export const view = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.div
    .class(dashboardStyles.shell)
    .children(
      rail(h, props, model),
      h.main.class(dashboardStyles.page).children(body(h, props, model))
    );
