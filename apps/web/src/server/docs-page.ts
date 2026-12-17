import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const press =
  "et-press cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

const docsStyles = {
  body: "m-0 text-sm leading-relaxed text-muted-foreground",
  brand:
    "m-0 text-sm font-semibold tracking-tight text-foreground whitespace-nowrap",
  brandMark:
    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground shadow-button",
  brandRow: "flex items-center gap-2",
  code: "m-0 overflow-x-auto rounded-xl border border-rule bg-surface p-4 text-xs leading-relaxed text-foreground",
  footer: "flex flex-wrap items-center gap-4 border-t border-rule pt-6 text-sm",
  header: "grid gap-2",
  heading: "m-0 text-base font-semibold tracking-tight text-foreground",
  lead: "m-0 text-base leading-relaxed text-muted-foreground",
  link: `rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground no-underline et-hover-surface et-hover-link ${focus} ${press}`,
  nav: "flex items-center gap-1",
  page: "mx-auto grid max-w-3xl gap-6 px-4 py-6 sm:px-8 sm:py-10",
  section:
    "grid min-w-0 gap-3 rounded-2xl border border-rule bg-surface-raised p-6 shadow-card",
  sections: "grid gap-4",
  title:
    "m-0 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl",
  topBar:
    "flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5",
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const snippet = `<script async src="https://api.endlesstesting.ai/api/sdk.js" data-site="shop.example.com"></script>`;

const section = (heading: string, blocks: readonly string[]) =>
  [
    `<section class="${docsStyles.section}">`,
    `<h2 class="${docsStyles.heading}">${heading}</h2>`,
    ...blocks,
    "</section>",
  ].join("\n");

const paragraph = (text: string) =>
  `<p class="${docsStyles.body}">${text}</p>`;

const codeBlock = (code: string) =>
  `<pre class="${docsStyles.code}"><code>${code}</code></pre>`;

const docsHtml = [
  `<main class="${docsStyles.page}">`,
  `<div class="${docsStyles.topBar}">`,
  `<div class="${docsStyles.brandRow}">`,
  `<span class="${docsStyles.brandMark}" aria-hidden="true">ET</span>`,
  `<p class="${docsStyles.brand}">Endless Testing</p>`,
  "</div>",
  `<nav class="${docsStyles.nav}" aria-label="Docs">`,
  `<a class="${docsStyles.link}" href="/">Pricing</a>`,
  `<a class="${docsStyles.link}" href="/app">Dashboard</a>`,
  "</nav>",
  "</div>",
  `<header class="${docsStyles.header}">`,
  `<h1 class="${docsStyles.title}">Endless Testing docs</h1>`,
  `<p class="${docsStyles.lead}">Calm conversion testing. Sticky at the edge, honest about confidence, safe by default.</p>`,
  "</header>",
  `<div class="${docsStyles.sections}">`,
  section("Quickstart", [
    paragraph(
      "Add one line to your site. The script never blocks paint and reports no client identifiers."
    ),
    codeBlock(escapeHtml(snippet)),
  ]),
  section("Sticky Edge Allocations", [
    paragraph(
      "Visitors are assigned at the edge with a hash of the page URL and their allocation, so the same visitor sees the same variant on every request and across tabs."
    ),
    paragraph(
      "No flicker, no layout shift, and no client round trip before the first paint."
    ),
  ]),
  section("Thompson Sampling", [
    paragraph(
      "Each variant keeps a live chance-to-beat estimate. A test only calls a winner when the evidence is strong enough to keep, never on a coin flip."
    ),
    paragraph(
      "Confidence is shown as a plain number, and the original copy stays live until the threshold is met."
    ),
  ]),
  section("Brand Safety Constitution", [
    paragraph(
      "Tests cannot remove the original copy. The control remains live until you keep a winner, and the kill switch serves the original copy to everyone."
    ),
    paragraph(
      "Every claim on the dashboard is verified against recorded impressions and conversions."
    ),
  ]),
  section("Bake Winner Export", [
    paragraph(
      "Keeping a winner returns a small code diff you can commit. The runtime stops experimenting and serves the winning copy until you remove it."
    ),
  ]),
  section("CLI / MCP Surfaces", [
    paragraph(
      "The same contracts drive the CLI and the MCP server. Run the dashboard actions from a terminal or from an agent without a separate API."
    ),
    codeBlock("endless-testing tests list --site shop.example.com"),
  ]),
  "</div>",
  `<footer class="${docsStyles.footer}">`,
  `<a class="${docsStyles.link}" href="/">Pricing</a>`,
  `<a class="${docsStyles.link}" href="/app">Open the dashboard</a>`,
  "</footer>",
  "</main>",
].join("\n");

export const docsCanonicalUrl = "https://endlesstesting.ai/docs";

export const renderDocsDocument = (assets: typeof EffectUiAssets.Type) =>
  renderDocument({
    assets: {
      entryScript: "",
      modulePreloads: [],
      stylesheets: assets.stylesheets,
    },
    canonical: docsCanonicalUrl,
    description:
      "Endless Testing docs: quickstart, sticky edge allocations, Thompson sampling, brand safety, and winner export.",
    handoff: "",
    html: docsHtml,
    title: "Endless Testing docs",
  });
