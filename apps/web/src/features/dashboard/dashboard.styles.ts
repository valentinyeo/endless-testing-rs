const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const press =
  "cursor-pointer transition-colors active:bg-rule disabled:cursor-not-allowed disabled:opacity-50";

export const dashboardStyles = {
  actionNotice:
    "m-0 rounded-md border border-rule bg-surface-raised px-small py-tight text-sm text-muted-foreground",
  aside: "flex w-56 shrink-0 flex-col gap-small border-r border-rule p-small",
  badge:
    "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums whitespace-nowrap",
  badgeDanger: "bg-danger-soft text-danger",
  badgeNeutral: "bg-rule text-muted-foreground",
  badgePositive: "bg-positive-soft text-positive",
  badgeWarning: "bg-warning-soft text-warning",
  banner:
    "m-0 rounded-md border border-rule bg-surface-raised px-small py-tight text-sm",
  back: `rounded-md px-2 py-1 text-left text-sm text-muted-foreground ${focus} ${press}`,
  brand: "m-0 text-sm font-semibold tracking-tight",
  chart: "h-32 w-full",
  chartAxis: "stroke-rule",
  chartOriginal: "stroke-rule-strong",
  chartVariant: "stroke-primary",
  comparison: "grid gap-small sm:grid-cols-2",
  comparisonCard:
    "m-0 rounded-md border border-rule bg-surface-raised p-small text-sm",
  comparisonLabel:
    "m-0 text-xs font-medium tracking-wide text-muted-foreground uppercase",
  details: "border-t border-rule pt-small",
  detailBody: "grid gap-small",
  detailHeader: "grid gap-tight",
  detailsSummary: `cursor-pointer py-2 text-sm text-muted-foreground ${focus}`,
  eyebrow: "m-0 text-sm text-muted-foreground",
  hero: "grid gap-tight",
  input: `rounded-md border border-rule bg-surface-raised px-small py-tight text-foreground ${focus}`,
  metric: "m-0 text-5xl font-semibold tracking-tight tabular-nums",
  nav: `rounded-md px-2 py-1 text-left text-sm text-muted-foreground hover:bg-surface-raised ${focus}`,
  navActive:
    "rounded-md bg-surface-raised px-2 py-1 text-left text-sm font-medium text-foreground",
  navList: "grid gap-1",
  page: "grid flex-1 content-start gap-section p-section",
  primary: `rounded-md bg-primary px-small py-tight text-sm font-medium text-primary-foreground ${focus} ${press}`,
  quote: "m-0 text-sm text-foreground",
  railFooter: "mt-auto grid gap-1 text-sm",
  railLink: `rounded-md px-2 py-1 text-sm text-muted-foreground no-underline hover:bg-surface-raised ${focus}`,
  row: `grid w-full grid-cols-1 items-start gap-2 rounded-md border border-rule bg-surface-raised p-small text-left ${focus} ${press}`,
  rowHeader: "flex items-center justify-between gap-small",
  rowMeta: "flex items-center gap-2 text-xs text-muted-foreground tabular-nums",
  rows: "grid list-none gap-2 p-0 m-0",
  section: "grid gap-small",
  secondary: `rounded-md border border-rule-strong bg-surface-raised px-small py-tight text-sm text-foreground ${focus} ${press}`,
  shell: "flex min-h-screen bg-canvas text-foreground",
  snippet:
    "m-0 overflow-x-auto rounded-md border border-rule bg-surface-raised p-small text-xs text-muted-foreground",
  statusDot: "inline-block h-2 w-2 rounded-full",
  title: "m-0 text-2xl font-semibold tracking-tight",
  titleRow: "flex items-center justify-between gap-small",
  trend: "h-8 w-28 shrink-0",
  trendLine: "stroke-positive",
  trust: "m-0 text-xs text-muted-foreground",
  visitor: "m-0 text-sm text-muted-foreground tabular-nums",
};
