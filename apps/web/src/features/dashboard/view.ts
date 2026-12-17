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

const statusBannerStyles: Record<DashboardStatusValue, string> = {
  empty: dashboardStyles.banner,
  error: dashboardStyles.bannerDanger,
  healthy: dashboardStyles.banner,
  kill_switched: dashboardStyles.bannerDanger,
  loading: dashboardStyles.banner,
  paused: dashboardStyles.bannerWarning,
  winner_ready: dashboardStyles.banner,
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

const experimentMeterFills: Record<ExperimentStatusValue, string> = {
  stopped: dashboardStyles.meterFillNeutral,
  testing: dashboardStyles.meterFillPrimary,
  winner: dashboardStyles.meterFillPositive,
};

const confidenceWidths: readonly string[] = [
  "w-0",
  "w-1/12",
  "w-2/12",
  "w-3/12",
  "w-4/12",
  "w-5/12",
  "w-6/12",
  "w-7/12",
  "w-8/12",
  "w-9/12",
  "w-10/12",
  "w-11/12",
  "w-full",
];

const confidenceWidthClass = (confidencePct: number): string => {
  const clamped = Math.min(100, Math.max(0, confidencePct));
  const index = Math.round((clamped / 100) * 12);

  return confidenceWidths.at(index) ?? "w-0";
};

const countLabel = (value: number) => value.toLocaleString("en-US");

const experimentCountLabel = (count: number) =>
  count === 1 ? "1 test" : `${countLabel(count)} tests`;

const activeExperimentCount = (
  experiments: readonly ExperimentSummaryValue[]
): number =>
  experiments.filter((experiment) => experiment.status !== "stopped").length;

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

const confidenceMeter = (
  h: DashboardHtml,
  experiment: ExperimentSummaryValue,
  large: boolean
) => {
  const trackClass = large
    ? dashboardStyles.meterTrackLarge
    : dashboardStyles.meterTrack;

  const widthClass = confidenceWidthClass(experiment.confidencePct);
  const fillClass = `${experimentMeterFills[experiment.status]} ${widthClass}`;

  return h.div
    .attrs({ "aria-hidden": "true", class: trackClass })
    .children(h.div.class(fillClass));
};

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

const brandBlock = (h: DashboardHtml, props: DashboardPropsValue) =>
  h.div
    .class(dashboardStyles.brandGroup)
    .children(
      h.div
        .class(dashboardStyles.brandRow)
        .children(
          h.span
            .attrs({ "aria-hidden": "true", class: dashboardStyles.brandMark })
            .children("ET"),
          h.p.class(dashboardStyles.brand).children("Endless Testing")
        ),
      h.p
        .attrs({ class: dashboardStyles.sitePill, title: props.siteHost })
        .children(props.siteHost)
    );

const statusIndicator = (h: DashboardHtml, model: DashboardModelValue) => {
  const dotClass = `${dashboardStyles.statusDot} ${statusDots[model.status]}`;

  return h.div
    .class(dashboardStyles.statusCard)
    .children(
      h.span.attrs({ "aria-hidden": "true", class: dotClass }),
      h.span
        .class(dashboardStyles.statusLabel)
        .children(statusLabels[model.status])
    );
};

const railFooter = (h: DashboardHtml) =>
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
    );

const navList = (h: DashboardHtml, model: DashboardModelValue) =>
  h.nav
    .attrs({ "aria-label": "Dashboard", class: dashboardStyles.navList })
    .children(
      navButton(h, model, "overview", "Overview"),
      navButton(h, model, "detail", "Active Test"),
      navButton(h, model, "setup", "Add Site")
    );

const railNav = (h: DashboardHtml, model: DashboardModelValue) =>
  h.div
    .class(dashboardStyles.navWrap)
    .children(navList(h, model), railFooter(h));

const rail = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.aside
    .class(dashboardStyles.aside)
    .children(
      h.div
        .class(dashboardStyles.asideTop)
        .children(brandBlock(h, props), statusIndicator(h, model)),
      railNav(h, model)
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
        .attrs({ class: dashboardStyles.pauseButton, type: "submit" })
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
          .attrs({ class: statusBannerStyles[status], role: "status" })
          .children(copy),
      ];
};

const experimentBadge = (h: DashboardHtml, status: ExperimentStatusValue) => {
  const badgeClass = `${dashboardStyles.badge} ${experimentBadges[status]}`;

  return h.span.class(badgeClass).children(experimentLabels[status]);
};

const experimentRow = (
  h: DashboardHtml,
  experiment: ExperimentSummaryValue
) => {
  const liftClass = experiment.liftLabel.startsWith("+")
    ? dashboardStyles.rowLiftPositive
    : dashboardStyles.rowLift;

  return h.li.key(experiment.id).children(
    h.button
      .attrs({
        "aria-label": `Open ${experiment.title}`,
        class: dashboardStyles.row,
        type: "button",
      })
      .on("click", Message.OpenedTest({ testId: experiment.id }))
      .children(
        h.div
          .class(dashboardStyles.rowHeader)
          .children(
            h.span.class(dashboardStyles.rowTitle).children(experiment.title),
            experimentBadge(h, experiment.status)
          ),
        h.div
          .class(dashboardStyles.rowMeta)
          .children(
            h.span.class(dashboardStyles.rowPath).children(experiment.path),
            h.span.class(liftClass).children(experiment.liftLabel),
            h.span.children(`${experiment.confidencePct}% confidence`),
            h.span.children(`${countLabel(experiment.visitors)} visitors`)
          ),
        confidenceMeter(h, experiment, false)
      )
  );
};

const kpiGrid = (h: DashboardHtml, props: DashboardPropsValue) => {
  const activeCount = activeExperimentCount(props.experiments);
  const totalCount = props.experiments.length;

  const experimentsMetric =
    totalCount === 0
      ? "0"
      : `${countLabel(activeCount)} / ${countLabel(totalCount)}`;

  const telemetryNote =
    props.weeklyVisitors === 0
      ? "Waiting for first visitors"
      : "Live database telemetry";

  const trafficLine = `${countLabel(props.weeklyVisitors)} weekly visitors on ${props.siteHost}`;

  return h.section
    .class(dashboardStyles.kpiGrid)
    .children(
      h.div
        .class(dashboardStyles.kpiCard)
        .children(
          h.p.class(dashboardStyles.kpiLabel).children("Headline lift"),
          h.p.class(dashboardStyles.kpiValue).children(props.headlineLift),
          h.p.class(dashboardStyles.visitor).children(telemetryNote)
        ),
      h.div
        .class(dashboardStyles.kpiCard)
        .children(
          h.p.class(dashboardStyles.kpiLabel).children("Weekly traffic"),
          h.p
            .class(dashboardStyles.kpiValue)
            .children(countLabel(props.weeklyVisitors)),
          h.p.class(dashboardStyles.visitor).children(trafficLine)
        ),
      h.div
        .class(dashboardStyles.kpiCard)
        .children(
          h.p.class(dashboardStyles.kpiLabel).children("Active experiments"),
          h.p.class(dashboardStyles.kpiValue).children(experimentsMetric),
          h.span
            .class(dashboardStyles.safetyBadge)
            .children("Safety constitution active")
        )
    );
};

const experimentsList = (h: DashboardHtml, props: DashboardPropsValue) => {
  if (props.experiments.length === 0) {
    return h.div.class(dashboardStyles.emptyCard).children(
      h.p
        .class(dashboardStyles.eyebrow)
        .children(
          "No experiments are running yet. Register your site and install the edge script to start testing."
        ),
      h.button
        .attrs({ class: dashboardStyles.primary, type: "button" })
        .on("click", Message.SelectedView({ view: "setup" }))
        .children("Set up your site")
    );
  }

  return h.ul
    .class(dashboardStyles.rows)
    .children(
      props.experiments.map((experiment) => experimentRow(h, experiment))
    );
};

const overview = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) => {
  const subtitle = `Autonomous conversion testing for ${props.siteHost} · ${statusLabels[model.status]}`;

  return h.section
    .class(dashboardStyles.detailBody)
    .children(
      h.header
        .class(dashboardStyles.titleRow)
        .children(
          h.div
            .class(dashboardStyles.detailHeader)
            .children(
              h.h1.class(dashboardStyles.title).children("Overview"),
              h.p.class(dashboardStyles.eyebrow).children(subtitle)
            ),
          pauseButton(h, props, model)
        ),
      ...statusBanner(h, model.status),
      ...actionNotice(h, model),
      kpiGrid(h, props),
      h.section
        .class(dashboardStyles.section)
        .children(
          h.div
            .class(dashboardStyles.sectionHeader)
            .children(
              h.h2.class(dashboardStyles.cardTitle).children("Experiments"),
              h.span
                .class(dashboardStyles.countPill)
                .children(experimentCountLabel(props.experiments.length))
            ),
          experimentsList(h, props)
        )
    );
};

const beforeCard = (h: DashboardHtml, experiment: ExperimentSummaryValue) => {
  const rateBadge = `${dashboardStyles.badge} ${dashboardStyles.badgeNeutral}`;

  return h.div
    .class(dashboardStyles.comparisonCard)
    .children(
      h.div
        .class(dashboardStyles.cardHeader)
        .children(
          h.p.class(dashboardStyles.comparisonLabel).children("Before"),
          h.span
            .class(rateBadge)
            .children(`${experiment.originalRate}% conversion`)
        ),
      h.p.class(dashboardStyles.quote).children(experiment.originalCopy)
    );
};

const afterCard = (h: DashboardHtml, experiment: ExperimentSummaryValue) =>
  h.div
    .class(dashboardStyles.comparisonAfter)
    .children(
      h.div
        .class(dashboardStyles.comparisonAfterHeader)
        .children(
          h.p.class(dashboardStyles.comparisonAfterLabel).children("After"),
          h.div
            .class(dashboardStyles.comparisonPills)
            .children(
              h.span
                .class(dashboardStyles.pillPositiveLight)
                .children(experiment.liftLabel),
              h.span
                .class(dashboardStyles.pillLight)
                .children(`${experiment.variantRate}% conversion`)
            )
        ),
      h.div
        .class(dashboardStyles.comparisonBody)
        .children(
          h.p.class(dashboardStyles.quote).children(experiment.variantCopy)
        )
    );

const comparison = (h: DashboardHtml, experiment: ExperimentSummaryValue) =>
  h.section
    .class(dashboardStyles.comparison)
    .children(beforeCard(h, experiment), afterCard(h, experiment));

const telemetryCard = (h: DashboardHtml, selected: ExperimentSummaryValue) => {
  const confidenceSummary = `${countLabel(selected.visitors)} observed visitors · ${selected.confidencePct}% Bayesian confidence`;
  const ratesSummary = `Original ${selected.originalRate}% · Variant ${selected.variantRate}%`;

  return h.section
    .class(dashboardStyles.card)
    .children(
      h.div
        .class(dashboardStyles.cardHeader)
        .children(
          h.h2
            .class(dashboardStyles.comparisonLabel)
            .children("Conversion rate"),
          h.span
            .class(dashboardStyles.safetyBadge)
            .children("Safety constitution active · Kill switch live")
        ),
      confidenceMeter(h, selected, true),
      h.div
        .class(dashboardStyles.rowMeta)
        .children(
          h.span.children(confidenceSummary),
          h.span.children(ratesSummary)
        )
    );
};

const detailActions = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  selected: ExperimentSummaryValue
) =>
  h.div.class(dashboardStyles.actionBar).children(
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
  );

const proofDetails = (h: DashboardHtml, selected: ExperimentSummaryValue) => {
  const proofNote = `Bayesian confidence ${selected.confidencePct}%. ${selected.liftLabel} lift.`;

  return h.details
    .class(dashboardStyles.details)
    .children(
      h.summary
        .class(dashboardStyles.detailsSummary)
        .children("Code diff and Bayesian proof"),
      h.div
        .class(dashboardStyles.detailsBody)
        .children(
          h.pre.class(dashboardStyles.snippet).children(selected.bakeDiff),
          h.p.class(dashboardStyles.eyebrow).children(proofNote)
        )
    );
};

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
            .children("No test is selected yet.")
        )
    );
  }

  return h.section.class(dashboardStyles.detailBody).children(
    h.button
      .attrs({ class: dashboardStyles.back, type: "button" })
      .on("click", Message.SelectedView({ view: "overview" }))
      .children("Back to overview"),
    h.header
      .class(dashboardStyles.titleRow)
      .children(
        h.div
          .class(dashboardStyles.detailHeader)
          .children(
            h.h1.class(dashboardStyles.title).children("Active Test"),
            h.p
              .class(dashboardStyles.eyebrow)
              .children(`${selected.title} on ${selected.path}`)
          ),
        experimentBadge(h, selected.status)
      ),
    comparison(h, selected),
    telemetryCard(h, selected),
    detailActions(h, props, selected),
    ...actionNotice(h, model),
    proofDetails(h, selected)
  );
};

const registerSiteCard = (h: DashboardHtml, model: DashboardModelValue) =>
  h.section.class(dashboardStyles.card).children(
    h.h2.class(dashboardStyles.cardTitle).children("Site configuration"),
    h.form
      .attrs({
        action: "/app/actions/site",
        class: dashboardStyles.form,
        method: "post",
      })
      .children(
        h.div.class(dashboardStyles.fieldGroup).children(
          h.label
            .attrs({ class: dashboardStyles.fieldLabel, for: "setup-url" })
            .children("Site URL"),
          h.input
            .attrs({
              autocapitalize: "none",
              autocorrect: "off",
              class: dashboardStyles.input,
              id: "setup-url",
              inputmode: "url",
              name: "site-url",
              placeholder: "https://example.com",
              type: "url",
            })
            .value(model.setupUrl)
            .on("input", ({ value }) => Message.ChangedSetupUrl({ url: value }))
        ),
        h.button
          .attrs({ class: dashboardStyles.primary, type: "submit" })
          .children("Register site")
      )
  );

const installCard = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.section
    .class(dashboardStyles.card)
    .children(
      h.div
        .class(dashboardStyles.cardHeader)
        .children(
          h.h2.class(dashboardStyles.cardTitle).children("Install"),
          h.span
            .class(dashboardStyles.countPill)
            .children("2.5 KB async edge script")
        ),
      h.p
        .class(dashboardStyles.eyebrow)
        .children(
          "Paste inside the document head. Sticky edge allocations serve without layout shift."
        ),
      h.pre.class(dashboardStyles.snippet).children(snippetFor(props, model))
    );

const setup = (
  h: DashboardHtml,
  props: DashboardPropsValue,
  model: DashboardModelValue
) =>
  h.section
    .class(dashboardStyles.detailBody)
    .children(
      h.header
        .class(dashboardStyles.detailHeader)
        .children(
          h.h1.class(dashboardStyles.title).children("Add Site"),
          h.p
            .class(dashboardStyles.eyebrow)
            .children("One script. Sticky allocations at the edge.")
        ),
      ...actionNotice(h, model),
      h.div
        .class(dashboardStyles.setupGrid)
        .children(registerSiteCard(h, model), installCard(h, props, model))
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
