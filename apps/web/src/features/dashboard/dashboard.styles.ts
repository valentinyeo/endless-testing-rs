const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const press =
  "et-press cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

export const dashboardStyles = {
  actionBar: "flex flex-wrap items-center gap-3",
  actionNotice:
    "m-0 rounded-xl border border-rule bg-surface-raised px-4 py-3 text-sm font-medium text-foreground shadow-card",
  aside:
    "et-safe-top sticky top-0 z-10 flex flex-col gap-2.5 border-b border-rule bg-surface px-4 pb-3 md:h-dvh md:w-64 md:shrink-0 md:gap-6 md:overflow-y-auto md:border-r md:border-b-0 md:p-5",
  asideTop:
    "flex items-center justify-between gap-3 md:flex-col md:items-stretch md:gap-4",
  back: `inline-flex w-fit items-center gap-1.5 rounded-lg border border-rule bg-surface-raised px-3 py-1.5 text-sm font-medium text-muted-foreground shadow-card et-hover-surface et-hover-link ${focus} ${press}`,
  badge:
    "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums whitespace-nowrap",
  badgeDanger: "bg-danger-soft text-danger",
  badgeNeutral: "bg-muted text-muted-foreground",
  badgePositive: "bg-positive-soft text-positive",
  badgeWarning: "bg-warning-soft text-warning",
  banner:
    "m-0 rounded-xl border border-rule bg-surface-raised px-4 py-3 text-sm text-foreground shadow-card",
  bannerDanger:
    "m-0 rounded-xl border border-rule bg-danger-soft px-4 py-3 text-sm font-medium text-danger",
  bannerWarning:
    "m-0 rounded-xl border border-rule bg-warning-soft px-4 py-3 text-sm font-medium text-warning",
  brand:
    "m-0 text-sm font-semibold tracking-tight text-foreground whitespace-nowrap",
  brandGroup:
    "flex min-w-0 items-center gap-2.5 md:flex-col md:items-start md:gap-2",
  brandMark:
    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground shadow-button",
  brandRow: "flex shrink-0 items-center gap-2",
  card: "grid min-w-0 content-start gap-4 rounded-xl border border-rule bg-surface-raised p-5 shadow-card sm:p-6",
  cardHeader: "flex flex-wrap items-center justify-between gap-2",
  cardTitle: "m-0 text-sm font-semibold tracking-tight text-foreground",
  chart: "block h-28 w-full overflow-visible",
  chartAxis: "stroke-rule",
  chartOriginal: "fill-none stroke-rule-strong stroke-2",
  chartVariant: "fill-none stroke-primary stroke-2",
  comparison: "grid gap-4 md:grid-cols-2",
  comparisonAfter:
    "grid min-w-0 content-start overflow-hidden rounded-xl border border-rule bg-surface-raised shadow-card",
  comparisonAfterHeader:
    "flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-positive-soft px-5 py-3",
  comparisonAfterLabel:
    "m-0 text-xs font-semibold tracking-wide text-positive uppercase",
  comparisonBody: "grid gap-2 p-5",
  comparisonCard:
    "grid min-w-0 content-start gap-4 rounded-xl border border-rule bg-surface-raised p-5 shadow-card",
  comparisonLabel:
    "m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
  comparisonPills: "flex flex-wrap items-center gap-2",
  countPill:
    "shrink-0 rounded-full border border-rule bg-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums whitespace-nowrap",
  detailBody: "grid gap-6",
  detailHeader: "grid min-w-0 gap-1",
  details:
    "overflow-hidden rounded-xl border border-rule bg-surface-raised shadow-card",
  detailsBody: "grid gap-3 border-t border-rule p-5",
  detailsSummary: `cursor-pointer px-5 py-3.5 text-sm font-medium text-foreground et-hover-surface ${focus}`,
  emptyCard:
    "grid justify-items-start gap-3 rounded-xl border border-rule bg-surface-raised p-6 shadow-card",
  eyebrow: "m-0 text-sm text-muted-foreground et-wrap-anywhere",
  fieldGroup: "grid gap-1.5",
  fieldLabel: "text-sm font-medium text-foreground",
  fieldRow: "grid gap-4 sm:grid-cols-2",
  form: "grid gap-4",
  input: `w-full rounded-lg border border-rule-strong bg-canvas px-3.5 py-2.5 text-foreground shadow-card ${focus}`,
  kpiCard:
    "grid min-w-0 content-between gap-2 rounded-xl border border-rule bg-surface-raised p-5 shadow-card",
  kpiGrid: "grid gap-4 sm:grid-cols-3",
  kpiLabel:
    "m-0 text-xs font-medium tracking-wide text-muted-foreground uppercase",
  kpiValue:
    "m-0 text-3xl font-semibold tracking-tight text-foreground tabular-nums sm:text-4xl",
  meterFillNeutral: "h-full rounded-full bg-rule-strong",
  meterFillPositive: "h-full rounded-full bg-positive",
  meterFillPrimary: "h-full rounded-full bg-primary",
  meterTrack: "h-1.5 w-full overflow-hidden rounded-full bg-muted",
  meterTrackLarge: "h-2 w-full overflow-hidden rounded-full bg-muted",
  nav: `shrink-0 whitespace-nowrap rounded-lg border border-transparent px-3 py-1.5 text-left text-sm font-medium text-muted-foreground et-hover-surface et-hover-link md:w-full ${focus} ${press}`,
  navActive: `shrink-0 whitespace-nowrap rounded-lg border border-rule bg-surface-raised px-3 py-1.5 text-left text-sm font-semibold text-foreground shadow-card md:w-full ${focus} ${press}`,
  navList: "flex shrink-0 items-center gap-1 md:grid md:gap-1",
  navWrap:
    "flex items-center justify-between gap-4 overflow-x-auto md:contents",
  page: "mx-auto grid w-full max-w-5xl min-w-0 flex-1 content-start gap-6 px-4 py-6 sm:px-8 sm:py-8",
  pauseButton: `inline-flex min-w-36 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-rule-strong bg-surface-raised px-3.5 py-2 text-sm font-medium text-foreground shadow-card et-hover-surface ${focus} ${press}`,
  pillLight:
    "inline-flex shrink-0 items-center rounded-full bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-foreground tabular-nums whitespace-nowrap",
  pillPositiveLight:
    "inline-flex shrink-0 items-center rounded-full bg-surface-raised px-2.5 py-0.5 text-xs font-semibold text-positive tabular-nums whitespace-nowrap",
  primary: `inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-button et-hover-primary ${focus} ${press}`,
  quote:
    "m-0 text-base leading-relaxed font-medium text-foreground et-wrap-anywhere",
  railFooter:
    "flex shrink-0 items-center gap-1 md:mt-auto md:grid md:gap-1 md:border-t md:border-rule md:pt-4",
  railLink: `block whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground no-underline et-hover-surface et-hover-link md:w-full md:text-sm ${focus} ${press}`,
  row: `et-card-press et-hover-card grid w-full grid-cols-1 items-start gap-3 rounded-xl border border-rule bg-surface-raised p-4 text-left shadow-card ${focus}`,
  rowHeader: "flex items-start justify-between gap-3",
  rowLift: "font-semibold text-foreground",
  rowLiftPositive: "font-semibold text-positive",
  rowMeta:
    "flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums",
  rowPath: "font-mono et-wrap-anywhere",
  rowTitle:
    "min-w-0 flex-1 text-sm font-semibold text-foreground et-wrap-anywhere",
  rows: "m-0 grid list-none gap-3 p-0",
  safetyBadge:
    "inline-flex w-fit items-center gap-1.5 rounded-full bg-positive-soft px-2.5 py-0.5 text-xs font-medium text-positive",
  secondary: `inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-rule-strong bg-surface-raised px-4 py-2 text-sm font-medium text-foreground shadow-card et-hover-surface ${focus} ${press}`,
  section: "grid gap-3",
  sectionHeader: "flex items-center justify-between gap-3",
  setupGrid: "grid gap-4 lg:grid-cols-2",
  shell: "flex min-h-dvh flex-col bg-canvas text-foreground md:flex-row",
  siteLink: `block max-w-full min-w-0 truncate rounded-md border border-transparent px-2 py-1 text-xs font-medium text-muted-foreground no-underline et-hover-surface et-hover-link ${focus} ${press}`,
  siteLinkActive: `block max-w-full min-w-0 truncate rounded-md border border-rule bg-surface-raised px-2 py-1 text-xs font-semibold text-foreground no-underline shadow-card ${focus} ${press}`,
  siteList:
    "flex max-w-full min-w-0 flex-wrap gap-1 md:grid md:w-full md:gap-1",
  sitePill:
    "max-w-full min-w-0 truncate rounded-md border border-rule bg-surface-raised px-2 py-0.5 text-xs font-medium text-muted-foreground",
  snippet:
    "m-0 overflow-x-auto rounded-lg border border-rule bg-surface p-4 text-xs leading-relaxed text-foreground",
  statusCard:
    "flex shrink-0 items-center gap-2 rounded-lg border border-rule bg-surface-raised px-2.5 py-1.5 shadow-card md:justify-between",
  statusDot: "inline-block h-2 w-2 shrink-0 rounded-full",
  statusLabel: "text-xs font-medium text-foreground whitespace-nowrap",
  title: "m-0 text-2xl font-semibold tracking-tight text-foreground",
  titleRow: "flex flex-wrap items-start justify-between gap-4",
  visitor: "m-0 text-xs text-muted-foreground tabular-nums et-wrap-anywhere",
};
