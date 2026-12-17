import { Schema } from "effect";

export const EffectUiAssets = Schema.Struct({
  entryScript: Schema.String,
  modulePreloads: Schema.Array(Schema.String),
  stylesheets: Schema.Array(Schema.String),
});

interface RenderedDocument {
  readonly assets: typeof EffectUiAssets.Type;
  readonly canonical: string;
  readonly description: string;
  readonly handoff: string;
  readonly html: string;
  readonly title: string;
}

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export const renderDocument = (application: RenderedDocument) =>
  [
    "<!doctype html>",
    '<html lang="en">',
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fafafa">',
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f1117">',
    '<link rel="icon" href="data:,">',
    `<title>${escapeAttribute(application.title)}</title>`,
    `<meta name="description" content="${escapeAttribute(application.description)}">`,
    `<link rel="canonical" href="${escapeAttribute(application.canonical)}">`,
    `<meta property="og:title" content="${escapeAttribute(application.title)}">`,
    `<meta property="og:description" content="${escapeAttribute(application.description)}">`,
    `<meta property="og:url" content="${escapeAttribute(application.canonical)}">`,
    application.handoff,
    ...application.assets.modulePreloads.map(
      (href) =>
        `<link rel="modulepreload" crossorigin href="${escapeAttribute(href)}">`
    ),
    ...application.assets.stylesheets.map(
      (href) =>
        `<link rel="stylesheet" crossorigin href="${escapeAttribute(href)}">`
    ),
    `</head><body><div id="root">${application.html}</div>`,
    ...(application.assets.entryScript === ""
      ? []
      : [
          `<script type="module" crossorigin src="${escapeAttribute(application.assets.entryScript)}"></script>`,
        ]),
    "</body></html>",
  ].join("\n");
