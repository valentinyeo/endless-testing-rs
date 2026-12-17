import { normalizePageUrl } from "@endless-testing/core/allocations";
import { validateCandidateVariant } from "@endless-testing/core/autonomous";
import { Duration, Effect, Option } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";

export interface AuditProposal {
  readonly bakeDiff: string;
  readonly changeType: "text";
  readonly element: string;
  readonly rationale: string;
  readonly safe: boolean;
  readonly selector: string;
  readonly originalCopy: string;
  readonly variantCopy: string;
}

export interface UrlAuditReport {
  readonly headline: string;
  readonly primaryCta: string;
  readonly proposals: readonly AuditProposal[];
  readonly title: string;
  readonly url: string;
}

const FORBIDDEN_WORDS: readonly string[] = [
  "revolutionary",
  "game-changer",
  "guaranteed",
  "10x",
];

const FILLER_WORDS = new Set([
  "please",
  "now",
  "here",
  "today",
  "just",
  "simply",
]);

const PRIVATE_HOST_PREFIXES: readonly string[] = [
  "127.",
  "10.",
  "192.168.",
  "169.254.",
  "0.",
];

const PRIVATE_HOST_SUFFIXES: readonly string[] = [
  ".localhost",
  ".local",
  ".internal",
];

const HEADLINE_WORD_LIMIT = 8;

const CTA_WORD_LIMIT = 6;

const HEADLINE_RATIONALE =
  "Reframes the hero headline in the page's own words.";

const CTA_RATIONALE = "Tightens the primary action into direct phrasing.";

const secondOctet = (hostname: string): number => {
  const parts = hostname.split(".");
  const value = Math.trunc(Number(parts[1] ?? ""));

  return Number.isFinite(value) ? value : -1;
};

const isPrivateIpv4 = (hostname: string): boolean => {
  const prefixed = PRIVATE_HOST_PREFIXES.some((prefix) =>
    hostname.startsWith(prefix)
  );

  if (prefixed) {
    return true;
  }

  if (!hostname.startsWith("172.")) {
    return false;
  }

  const octet = secondOctet(hostname);

  return octet >= 16 && octet <= 31;
};

const isPrivateHostname = (hostname: string): boolean => {
  if (hostname.length === 0 || !hostname.includes(".")) {
    return true;
  }

  if (hostname === "localhost") {
    return true;
  }

  if (hostname.includes("[") || hostname.includes("]")) {
    return true;
  }

  if (hostname.includes(":")) {
    return true;
  }

  const suffixed = PRIVATE_HOST_SUFFIXES.some((suffix) =>
    hostname.endsWith(suffix)
  );

  return suffixed || isPrivateIpv4(hostname);
};

export const isSafePublicAuditUrl = (rawUrl: string): string | null => {
  const canonical = normalizePageUrl(rawUrl);

  if (canonical === null) {
    return null;
  }

  const url = new URL(canonical);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }

  return isPrivateHostname(url.hostname) ? null : canonical;
};

const decodeEntities = (value: string): string =>
  value
    .replaceAll("&nbsp;", " ")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const plainText = (value: string): string =>
  decodeEntities(value.replaceAll(/<[^>]*>/gu, " "))
    .replaceAll(/\s+/gu, " ")
    .trim();

const tagPattern = (tag: string): RegExp =>
  new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "iu");

const primaryAnchorPattern =
  /<a\b[^>]*class\s*=\s*(?<quote>["'])[^"']*\bbtn[^"']*\k<quote>[^>]*>(?<text>[\s\S]*?)<\/a>/iu;

const primaryButtonPattern = /<button\b[^>]*>(?<text>[\s\S]*?)<\/button>/iu;

const extractTagText = (html: string, tag: string): string => {
  const match = tagPattern(tag).exec(html);

  if (match === null) {
    return "";
  }

  return plainText(match[1] ?? "");
};

const matchTextAt = (html: string, pattern: RegExp): string | null => {
  const match = pattern.exec(html);

  if (match === null) {
    return null;
  }

  return plainText(match.groups?.text ?? "");
};

const primaryCtaText = (html: string): string =>
  matchTextAt(html, primaryAnchorPattern) ??
  matchTextAt(html, primaryButtonPattern) ??
  "";

const toSentence = (value: string): string => {
  const collapsed = value.replaceAll(/\s+/gu, " ").trim();
  const trimmed = collapsed.replaceAll(/[.,;:!?\s]+$/gu, "");

  if (trimmed.length === 0) {
    return "";
  }

  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
};

const tightenCopy = (value: string, limit: number): string => {
  const sentence = toSentence(value);

  if (sentence.length === 0) {
    return "";
  }

  const words = sentence
    .split(" ")
    .filter((word) => word.length > 0)
    .filter((word) => !FILLER_WORDS.has(word.toLowerCase()));

  if (words.length === 0) {
    return sentence;
  }

  return words.slice(0, limit).join(" ");
};

const lowerFirst = (value: string): string =>
  `${value.charAt(0).toLowerCase()}${value.slice(1)}`;

const lowerFirstWord = (value: string): string => {
  const spaceAt = value.indexOf(" ");
  const head = spaceAt === -1 ? value : value.slice(0, spaceAt);
  const tail = spaceAt === -1 ? "" : value.slice(spaceAt);
  const rest = head.slice(1);
  const plainWord = rest === rest.toLowerCase();

  return `${plainWord ? lowerFirst(head) : head}${tail}`;
};

const firstDistinct = (
  original: string,
  reframes: readonly (string | null)[]
): string | null => {
  for (const reframe of reframes) {
    if (reframe !== null && reframe.length > 0 && reframe !== original) {
      return reframe;
    }
  }

  return null;
};

const reframeShipped = (value: string): string | null => {
  const match = /^(?<lead>.+?),\s+shipped\s+(?<rest>.+)$/iu.exec(value);

  if (match === null) {
    return null;
  }

  const lead = match.groups?.lead ?? "";
  const rest = match.groups?.rest ?? "";

  if (lead.length === 0 || rest.length === 0) {
    return null;
  }

  return `Ship ${lowerFirst(lead)}, ${rest}`;
};

const reframeTwoClause = (value: string): string | null => {
  const commaAt = value.indexOf(", ");

  if (commaAt <= 0) {
    return null;
  }

  const lead = toSentence(value.slice(0, commaAt));
  const rest = toSentence(value.slice(commaAt + 2));

  if (lead.length === 0 || rest.length === 0) {
    return null;
  }

  return `${rest}: ${lowerFirstWord(lead)}.`;
};

const FILLER_PREFIXES: readonly string[] = [
  "Welcome to ",
  "Introducing ",
  "Simple ",
  "The ",
];

const stripFillerPrefix = (value: string): string | null => {
  const lowered = value.toLowerCase();

  const prefix = FILLER_PREFIXES.find((candidate) =>
    lowered.startsWith(candidate.toLowerCase())
  );

  if (prefix === undefined) {
    return null;
  }

  return toSentence(value.slice(prefix.length));
};

const IMPERATIVE_VERBS = new Set([
  "book",
  "build",
  "get",
  "grow",
  "join",
  "learn",
  "make",
  "request",
  "schedule",
  "see",
  "ship",
  "sign",
  "start",
  "talk",
  "try",
]);

const plainReframe = (value: string): string => {
  const first = value.split(" ")[0] ?? "";

  return IMPERATIVE_VERBS.has(first.toLowerCase())
    ? `How to ${lowerFirstWord(value)}`
    : `Get ${lowerFirstWord(value)}`;
};

const headlineVariant = (value: string): string => {
  const original = toSentence(value);

  if (original.length === 0) {
    return original;
  }

  const reframed = firstDistinct(original, [
    reframeShipped(original),
    reframeTwoClause(original),
    stripFillerPrefix(original),
  ]);

  return reframed ?? plainReframe(original);
};

interface CtaReframe {
  readonly prefix: string;
  readonly replacement: string;
}

const CTA_REFRAMES: readonly CtaReframe[] = [
  { prefix: "book a ", replacement: "Get your " },
  { prefix: "schedule a ", replacement: "Book your " },
  { prefix: "request a ", replacement: "Get your " },
  { prefix: "start ", replacement: "Try " },
  { prefix: "sign up", replacement: "Get started" },
];

const reframeCtaPrefix = (value: string): string | null => {
  const lowered = value.toLowerCase();

  const found = CTA_REFRAMES.find((reframe) =>
    lowered.startsWith(reframe.prefix)
  );

  if (found === undefined) {
    return null;
  }

  return `${found.replacement}${value.slice(found.prefix.length)}`;
};

const ctaVariant = (value: string): string => {
  const original = toSentence(value);

  if (original.length === 0) {
    return original;
  }

  const reframed = reframeCtaPrefix(original);

  if (reframed !== null && reframed !== original) {
    return reframed;
  }

  return `Get started: ${original}`;
};

const toProposal = (
  selector: string,
  element: string,
  originalCopy: string,
  variantCopy: string,
  rationale: string
): AuditProposal | null => {
  if (originalCopy.length === 0 || variantCopy.length === 0) {
    return null;
  }

  const result = validateCandidateVariant(
    {
      changes: [
        {
          applyTiming: "immediate",
          changeType: "text",
          enabled: true,
          innerHtml: variantCopy,
          once: true,
          selector,
          selectorType: "css",
          sortOrder: 0,
        },
      ],
      claimSafetyFlags: [],
      claimsGrounded: true,
      clsDeltaMs: 0,
      consoleErrorCount: 0,
      copy: variantCopy,
      mobileOverflowPx: 0,
      name: element,
    },
    FORBIDDEN_WORDS,
    []
  );

  return {
    bakeDiff: `- ${originalCopy}\n+ ${variantCopy}`,
    changeType: "text",
    element,
    rationale,
    safe: result.passed,
    selector,
    originalCopy,
    variantCopy,
  };
};

const isProposal = (value: AuditProposal | null): value is AuditProposal =>
  value !== null;

export const auditHtmlDocument = (
  canonicalUrl: string,
  html: string
): UrlAuditReport => {
  const title = extractTagText(html, "title");
  const headline = extractTagText(html, "h1");
  const cta = primaryCtaText(html);
  const headlineSource = headline.length > 0 ? headline : title;

  const proposals = [
    toProposal(
      "h1",
      "Hero headline",
      headlineSource,
      headlineVariant(tightenCopy(headlineSource, HEADLINE_WORD_LIMIT)),
      HEADLINE_RATIONALE
    ),
    toProposal(
      "a.btn-primary, button",
      "Primary CTA",
      cta,
      ctaVariant(tightenCopy(cta, CTA_WORD_LIMIT)),
      CTA_RATIONALE
    ),
  ].filter(isProposal);

  return {
    headline: headlineSource,
    primaryCta: cta,
    proposals,
    title,
    url: canonicalUrl,
  };
};

export const fetchPublicHtml = (
  canonicalUrl: string
): Effect.Effect<string | null> =>
  Effect.gen(function* fetchPublicHtmlEffect() {
    const client = yield* HttpClient.HttpClient;

    const response = yield* client
      .get(canonicalUrl)
      .pipe(Effect.timeoutOption(Duration.seconds(5)));

    if (Option.isNone(response)) {
      yield* Effect.logWarning(`Live audit timed out for ${canonicalUrl}`);

      return null;
    }

    return yield* response.value.text;
  }).pipe(
    Effect.tapCause((cause) =>
      Effect.logWarning("Live url audit fetch failed", cause)
    ),
    Effect.orElseSucceed(() => null),
    Effect.provide(FetchHttpClient.layer)
  );

export const runLiveUrlAudit = (
  rawUrl: string,
  fetchHtml: (url: string) => Effect.Effect<string | null> = fetchPublicHtml
): Effect.Effect<UrlAuditReport | null> =>
  Effect.gen(function* runLiveUrlAuditEffect() {
    const safeUrl = isSafePublicAuditUrl(rawUrl);

    if (safeUrl === null) {
      return null;
    }

    const html = yield* fetchHtml(safeUrl);

    if (html === null || html.length === 0) {
      return null;
    }

    return auditHtmlDocument(safeUrl, html);
  });

export const hasEdgeSnippet = (html: string): boolean => {
  const lowered = html.toLowerCase();

  return (
    lowered.includes("api/sdk.js") || lowered.includes("endlesstesting.ai")
  );
};

export const verifyLiveSnippet = (
  siteHost: string,
  fetchHtml: (url: string) => Effect.Effect<string | null> = fetchPublicHtml
): Effect.Effect<boolean> =>
  Effect.gen(function* verifyLiveSnippetEffect() {
    const trimmed = siteHost.trim();

    if (trimmed.length === 0) {
      return false;
    }

    const candidate = trimmed.includes("://")
      ? trimmed
      : `https://${trimmed}/`;

    const safeUrl = isSafePublicAuditUrl(candidate);

    if (safeUrl === null) {
      return false;
    }

    const { hostname } = new URL(safeUrl);
    const html = yield* fetchHtml(`https://${hostname}/`);

    if (html === null || html.length === 0) {
      return false;
    }

    return hasEdgeSnippet(html);
  });
