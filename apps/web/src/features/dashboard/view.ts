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

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

const curvePoints = (start: number, end: number) =>
  [0, 1, 2, 3, 4, 5]
    .map((step) => {
      const fraction = step / 5;
      const rate = start + (end - start) * fraction;
      const x = 12 + step * 58;
      const y = clamp(104 - rate * 4, 12, 104);

      return `${x},${y}`;
    })
    .join(" ");

const snippetFor = (props: DashboardPropsValue) =>
  `<script async src="https://${props.snippetHost}/api/sdk.js" data-site="${props.siteHost}"></script>`;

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
          .children("Docs")
      )
  );

const pauseButton = (h: DashboardHtml, model: DashboardModelValue) =>
  h.button
    .attrs({ class: dashboardStyles.secondary, type: "button" })
    .on("click", Message.ToggledPause())
    .children(model.status === "paused" ? "Resume testing" : "Pause testing");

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

const trend = (h: DashboardHtml) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      class: dashboardStyles.trend,
      viewBox: "0 0 120 32",
    })
    .children(
      h.polyline.attrs({
        class: dashboardStyles.trendLine,
        fill: "none",
        points: "2,26 26,22 50,18 74,14 98,7 118,4",
        "stroke-linecap": "round",
        "stroke-width": "2",
      })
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
          pauseButton(h, model)
        ),
      ...statusBanner(h, model.status),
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
              trend(h)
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

const chart = (h: DashboardHtml, experiment: ExperimentSummaryValue) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      class: dashboardStyles.chart,
      viewBox: "0 0 310 120",
    })
    .children(
      h.line.attrs({
        class: dashboardStyles.chartAxis,
        x1: "12",
        x2: "302",
        y1: "104",
        y2: "104",
      }),
      h.polyline.attrs({
        class: dashboardStyles.chartOriginal,
        fill: "none",
        points: curvePoints(experiment.originalRate, experiment.originalRate),
        "stroke-linecap": "round",
        "stroke-width": "2",
      }),
      h.polyline.attrs({
        class: dashboardStyles.chartVariant,
        fill: "none",
        points: curvePoints(experiment.originalRate, experiment.variantRate),
        "stroke-linecap": "round",
        "stroke-width": "2",
      })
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
        chart(h, selected),
        h.p
          .class(dashboardStyles.rowMeta)
          .children(
            `Original ${selected.originalRate}% · Variant ${selected.variantRate}%`
          )
      ),
    h.p
      .class(dashboardStyles.trust)
      .children("Verified claims · 0 layout shift · 0 errors"),
    h.div.class("flex flex-wrap gap-2").children(
      h.button
        .attrs({ class: dashboardStyles.primary, type: "button" })
        .on("click", Message.PromotedWinner({ testId: selected.id }))
        .children("Keep winner permanently"),
      h.button
        .attrs({ class: dashboardStyles.secondary, type: "button" })
        .on("click", Message.StoppedTest({ testId: selected.id }))
        .children("Stop test")
    ),
    ...(model.actionNotice === ""
      ? []
      : [
          h.p
            .attrs({ class: dashboardStyles.actionNotice, role: "status" })
            .children(model.actionNotice),
        ]),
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
    h.section
      .class(dashboardStyles.comparisonCard)
      .children(
        h.p.class(dashboardStyles.comparisonLabel).children("First test"),
        h.p
          .class(dashboardStyles.quote)
          .children("Pricing headline on /pricing."),
        h.p
          .class(dashboardStyles.visitor)
          .children("Original copy stays live until 97% confidence.")
      ),
    h.section
      .class(dashboardStyles.section)
      .children(
        h.h2.class(dashboardStyles.eyebrow).children("Install"),
        h.pre.class(dashboardStyles.snippet).children(snippetFor(props))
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
