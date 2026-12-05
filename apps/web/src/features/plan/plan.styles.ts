const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const planStyles = {
  card: "mx-auto my-section grid max-w-md gap-small rounded-lg border border-rule bg-muted p-section",
  cta: `rounded-lg border border-rule-strong bg-button px-small py-tight text-center text-button-ink no-underline ${focus}`,
  diff: "m-0 overflow-x-auto rounded-lg bg-muted p-tight text-sm",
  eyebrow: "m-0 text-sm text-muted-foreground",
  header: "grid gap-tight",
  input: `rounded-lg border border-rule-strong bg-surface-raised px-small py-tight text-foreground ${focus}`,
  lead: "m-0 text-muted-foreground",
  list: "m-0 grid list-none gap-small p-0",
  nav: "flex gap-small text-sm",
  navLink: `text-muted-foreground no-underline ${focus}`,
  note: "m-0 text-sm text-muted-foreground",
  page: "mx-auto grid max-w-2xl gap-section p-section",
  price: "m-0 text-4xl font-bold",
  title: "m-0 text-3xl font-bold",
  toggle: `rounded-lg border border-rule-strong bg-button px-small py-tight text-button-ink aria-pressed:bg-brand-soft aria-pressed:text-brand-soft-foreground ${focus}`,
  toggles: "flex gap-tight",
};
