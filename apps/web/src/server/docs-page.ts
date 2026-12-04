import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const docsStyles = {
  body: "m-0 text-sm text-muted-foreground",
  code: "m-0 overflow-x-auto rounded-md border border-rule bg-surface-raised p-small text-xs text-foreground",
  footer: "flex gap-small border-t border-rule pt-small text-sm",
  header: "grid gap-tight",
  heading: "m-0 text-lg font-semibold",
  lead: "m-0 text-muted-foreground",
  link: `text-muted-foreground no-underline ${focus}`,
  list: "m-0 grid list-disc gap-1 pl-5 text-sm text-muted-foreground",
  page: "mx-auto grid max-w-3xl gap-section p-section",
  section: "grid gap-tight",
  title: "m-0 text-3xl font-semibold tracking-tight",
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const snippet = `<script async src="https://api.endlesstesting.ai/api/sdk.js" data-site="shop.example.com"></script>`;

const section = (heading: string, paragraphs: ReadonlyArray<string>) =>
  [
    `<section class="${docsStyles.section}">`,
    `<h2 class="${docsStyles.heading}">${heading}</h2>`,
    ...paragraphs.map((text) => `<p class="${docsStyles.body}">${text}</p>`),
    "</section>",
  ].join("\n");

const docsHtml = [
  `<main class="${docsStyles.page}">`,
  `<header class="${docsStyles.header}">`,
  `<h1 class="${docsStyles.title}">Endless Testing docs</h1>`,
  `<p class="${docsStyles.lead}">Calm conversion testing. Sticky at the edge, honest about confidence, safe by default.</p>`,
  "</header>",
  `<nav class="${docsStyles.footer}">`,
  `<a class="${docsStyles.link}" href="/">Pricing</a>`,
  `<a class="${docsStyles.link}" href="/app">Dashboard</a>`,
  "</nav>",
  section("Quickstart", [
    "Add one line to your site. The script never blocks paint and reports no client identifiers.",
    `<pre class="${docsStyles.code}"><code>${escapeHtml(snippet)}</code></pre>`,
  ]),
  section("Sticky Edge Allocations", [
    "Visitors are assigned at the edge with a hash of the page URL and their allocation, so the same visitor sees the same variant on every request and across tabs.",
    "No flicker, no layout shift, and no client round trip before the first paint.",
  ]),
  section("Thompson Sampling", [
    "Each variant keeps a live chance-to-beat estimate. A test only calls a winner when the evidence is strong enough to keep, never on a coin flip.",
    "Confidence is shown as a plain number, and the original copy stays live until the threshold is met.",
  ]),
  section("Brand Safety Constitution", [
    "Tests cannot remove the original copy. The control remains live until you keep a winner, and the kill switch serves the original copy to everyone.",
    "Every claim on the dashboard is verified against recorded impressions and conversions.",
  ]),
  section("Bake Winner Export", [
    "Keeping a winner returns a small code diff you can commit. The runtime stops experimenting and serves the winning copy until you remove it.",
  ]),
  section("CLI / MCP Surfaces", [
    "The same contracts drive the CLI and the MCP server. Run the dashboard actions from a terminal or from an agent without a separate API.",
    `<pre class="${docsStyles.code}"><code>endless-testing tests list --site shop.example.com</code></pre>`,
  ]),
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
