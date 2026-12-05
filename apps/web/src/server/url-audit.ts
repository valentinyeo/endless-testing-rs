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

const FILLER_WORDS: readonly string[] = [
  "please",
  "now",
  "here",
  "today",
  "just",
  "simply",
];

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
  const value = Number.parseInt(parts[1] ?? "", 10);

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
  /<a\b[^>]*class\s*=\s*(["'])[^"']*\bbtn[^"']*\1[^>]*>([\s\S]*?)<\/a>/iu;

const primaryButtonPattern = /<button\b[^>]*>([\s\S]*?)<\/button>/iu;

const extractTagText = (html: string, tag: string): string => {
  const match = tagPattern(tag).exec(html);

  if (match === null) {
    return "";
  }

  return plainText(match[1] ?? "");
};

const matchTextAt = (
  html: string,
  pattern: RegExp,
  group: number
): string | null => {
  const match = pattern.exec(html);

  if (match === null) {
    return null;
  }

  return plainText(match[group] ?? "");
};

const primaryCtaText = (html: string): string =>
  matchTextAt(html, primaryAnchorPattern, 2) ??
  matchTextAt(html, primaryButtonPattern, 1) ??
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
    .filter((word) => !FILLER_WORDS.includes(word.toLowerCase()));

  if (words.length === 0) {
    return sentence;
  }

  return words.slice(0, limit).join(" ");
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
      tightenCopy(headlineSource, HEADLINE_WORD_LIMIT),
      HEADLINE_RATIONALE
    ),
    toProposal(
      "a.btn-primary, button",
      "Primary CTA",
      cta,
      tightenCopy(cta, CTA_WORD_LIMIT),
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
