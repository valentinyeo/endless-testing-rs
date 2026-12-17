const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const press =
  "et-press cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

export const planStyles = {
  auditCard:
    "grid min-w-0 content-start gap-5 rounded-2xl border border-rule bg-surface-raised p-6 shadow-card sm:p-8 lg:col-span-7",
  auditError:
    "m-0 rounded-xl border border-rule bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger",
  brand:
    "m-0 text-sm font-semibold tracking-tight text-foreground whitespace-nowrap",
  brandMark:
    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground shadow-button",
  brandRow: "flex items-center gap-2",
  columns: "grid items-start gap-6 lg:grid-cols-12",
  cta: `block w-full rounded-xl bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground no-underline shadow-button et-hover-primary ${focus} ${press}`,
  diff: "m-0 overflow-x-auto rounded-xl border border-rule bg-surface p-4 text-xs leading-relaxed text-foreground",
  eyebrow:
    "inline-flex w-fit items-center rounded-full bg-positive-soft px-3 py-1 text-xs font-medium text-positive",
  featureItem: "m-0 text-sm text-muted-foreground",
  featureList:
    "m-0 grid list-none gap-2 border-t border-rule pt-4 p-0 text-sm text-muted-foreground",
  form: "grid gap-3",
  header: "grid max-w-3xl gap-4",
  input: `w-full rounded-xl border border-rule-strong bg-canvas px-3.5 py-2.5 text-foreground shadow-card ${focus}`,
  label: "text-base font-semibold tracking-tight text-foreground",
  lead: "m-0 text-base leading-relaxed text-muted-foreground sm:text-lg",
  list: "m-0 grid list-none gap-4 border-t border-rule pt-5 p-0",
  nav: "flex items-center gap-1 text-sm",
  navLink: `rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground no-underline et-hover-surface et-hover-link ${focus} ${press}`,
  note: "m-0 text-sm leading-relaxed text-muted-foreground et-wrap-anywhere",
  page: "mx-auto grid max-w-5xl gap-8 px-4 py-6 sm:px-8 sm:py-10",
  price:
    "m-0 text-4xl font-semibold tracking-tight text-foreground tabular-nums sm:text-5xl",
  priceBlock: "grid gap-1",
  pricingCard:
    "grid min-w-0 content-start gap-5 rounded-2xl border border-rule bg-surface-raised p-6 shadow-card sm:p-8 lg:col-span-5",
  proposalCard:
    "grid min-w-0 gap-2.5 rounded-xl border border-rule bg-canvas p-4",
  proposalChange: "m-0 text-sm font-medium text-foreground et-wrap-anywhere",
  proposalTag:
    "m-0 font-mono text-xs font-medium text-muted-foreground et-wrap-anywhere",
  secondary: `inline-flex w-full items-center justify-center rounded-xl border border-rule-strong bg-surface-raised px-4 py-2.5 text-sm font-medium text-foreground shadow-card et-hover-surface sm:w-fit ${focus} ${press}`,
  title:
    "m-0 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl",
  toggle: `rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground aria-pressed:bg-surface-raised aria-pressed:text-foreground aria-pressed:shadow-card ${focus} ${press}`,
  toggles:
    "grid grid-cols-2 gap-1 rounded-xl border border-rule bg-surface p-1",
  topBar:
    "flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5",
};
