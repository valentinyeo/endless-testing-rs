import { Option, Schema } from "effect";

import { AnalyticsEventTypeSchema } from "./domain.js";
import type { VariantChange } from "./domain.js";

export const BOT_UA_FRAGMENTS: readonly string[] = [
  "bot",
  "crawl",
  "spider",
  "slurp",
  "headless",
  "lighthouse",
  "pagespeed",
  "observatory",
  "facebookexternalhit",
  "ptst",
  "gtmetrix",
  "pingdom",
  "phantomjs",
  "selenium",
  "puppeteer",
  "playwright",
  "python-requests",
  "curl/",
  "wget/",
  "node-fetch",
  "axios/",
  "go-http-client",
  "smoke-test",
];

export const isBotUserAgent = (ua?: string | null): boolean => {
  if (ua === null || ua === undefined || ua.length === 0) {
    return false;
  }

  const lowered = ua.toLowerCase();

  return BOT_UA_FRAGMENTS.some((fragment) => lowered.includes(fragment));
};

export const normalizePageUrl = (input: string): string | null => {
  if (!URL.canParse(input)) {
    return null;
  }

  const url = new URL(input);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }

  url.hash = "";
  url.search = "";

  if (url.pathname !== "/") {
    url.pathname = url.pathname.replace(/\/+$/u, "");
  }

  return url.toString();
};

const base64UrlAlphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const decodeBase64UrlBytes = (encoded: string): Uint8Array | null => {
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;

  for (const char of encoded.replaceAll("=", "")) {
    const index = base64UrlAlphabet.indexOf(char);

    if (index === -1) {
      return null;
    }

    accumulator = accumulator * 64 + index;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;

      const divisor = 2 ** bits;

      bytes.push(Math.floor(accumulator / divisor));
      accumulator %= divisor;
    }
  }

  return Uint8Array.from(bytes);
};

const KnownAllocationsJson = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown)
);

const isNonEmptyString = Schema.is(Schema.NonEmptyString);

export const parseKnownAllocations = (
  encoded: string
): Readonly<Record<string, string>> => {
  if (encoded.length === 0) {
    return {};
  }

  const bytes = decodeBase64UrlBytes(encoded);

  if (bytes === null) {
    return {};
  }

  const parsed = Schema.decodeUnknownOption(KnownAllocationsJson)(
    new TextDecoder().decode(bytes)
  );

  if (Option.isNone(parsed)) {
    return {};
  }

  const entries: [string, string][] = [];

  for (const [testId, variantId] of Object.entries(parsed.value)) {
    if (isNonEmptyString(variantId)) {
      entries.push([testId, variantId]);
    }
  }

  return Object.fromEntries(entries);
};

const PARK_MILLER_MODULUS = 2_147_483_647;

const PARK_MILLER_MULTIPLIER = 48_271;

export const seededRng = (seed: string): (() => number) => {
  let state = 1;

  for (const char of seed) {
    state =
      (state * 131 + (char.codePointAt(0) ?? 0) + 1) % PARK_MILLER_MODULUS;
  }

  state = Math.max(1, state);

  return () => {
    state = (state * PARK_MILLER_MULTIPLIER) % PARK_MILLER_MODULUS;

    return state / PARK_MILLER_MODULUS;
  };
};

const MAX_GAMMA_ATTEMPTS = 1000;

const randNormal = (rng: () => number): number =>
  Math.sqrt(-2 * Math.log(rng())) * Math.cos(2 * Math.PI * rng());

export const randGamma = (
  alpha: number,
  scale = 1,
  rng: () => number = Math.random
): number => {
  if (!(alpha > 0)) {
    return 0;
  }

  if (alpha < 1) {
    const boosted = randGamma(alpha + 1, 1, rng);

    return scale * boosted * rng() ** (1 / alpha);
  }

  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);

  for (let attempt = 0; attempt < MAX_GAMMA_ATTEMPTS; attempt += 1) {
    const x = randNormal(rng);
    const base = 1 + c * x;

    if (base > 0) {
      const v = base * base * base;
      const u = rng();

      if (
        u < 1 - 0.0331 * x ** 4 ||
        Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))
      ) {
        return d * v * scale;
      }
    }
  }

  return d * scale;
};

export const randBeta = (
  alpha: number,
  beta: number,
  rng: () => number = Math.random
): number => {
  const x = randGamma(alpha, 1, rng);
  const y = randGamma(beta, 1, rng);
  const total = x + y;

  return total > 0 ? x / total : alpha / (alpha + beta);
};

export interface ThompsonArmInput {
  readonly conversions: number;
  readonly impressions: number;
  readonly variantId: string;
}

export interface ThompsonScore {
  readonly alpha: number;
  readonly beta: number;
  readonly ctrObserved: number;
  readonly score: number;
  readonly variantId: string;
}

export const thompsonRank = (
  inputs: readonly ThompsonArmInput[],
  rng: () => number = Math.random
): readonly ThompsonScore[] => {
  const scores = inputs.map((arm): ThompsonScore => {
    const conversions = Math.max(0, arm.conversions);
    const impressions = Math.max(conversions, arm.impressions);
    const alpha = 1 + conversions;
    const beta = 1 + (impressions - conversions);

    return {
      alpha,
      beta,
      ctrObserved: impressions > 0 ? conversions / impressions : 0,
      score: Math.min(1, Math.max(0, randBeta(alpha, beta, rng))),
      variantId: arm.variantId,
    };
  });

  return scores.toSorted((left, right) => right.score - left.score);
};

export const AllocationSourceSchema = Schema.Literals([
  "sticky_client",
  "sticky_hash",
  "fresh_sample",
  "winner",
]);

export type AllocationSource = typeof AllocationSourceSchema.Type;

export interface AllocationCandidateVariant {
  readonly changes: readonly VariantChange[];
  readonly conversions: number;
  readonly css: string | null;
  readonly id: string;
  readonly impressions: number;
  readonly isControl: boolean;
  readonly js: string | null;
  readonly key: string;
}

export interface AllocationCandidateTest {
  readonly id: string;
  readonly mode: "running" | "winner";
  readonly selector: string | null;
  readonly variants: readonly AllocationCandidateVariant[];
}

export interface AllocationCandidateSnapshot {
  readonly domainId: string | null;
  readonly generatedAt: number;
  readonly killSwitchActive: boolean;
  readonly runId: string | null;
  readonly schemaVersion: 3;
  readonly tests: readonly AllocationCandidateTest[];
  readonly url: string;
}

export interface AllocationRow {
  readonly allocationSource: AllocationSource;
  readonly changes: readonly VariantChange[];
  readonly css: string | null;
  readonly domainId: string;
  readonly isControl: boolean;
  readonly js: string | null;
  readonly key: string;
  readonly runId: string;
  readonly selector: string | null;
  readonly testId: string;
  readonly variantId: string;
}

interface PickedVariant {
  readonly source: AllocationSource;
  readonly variant: AllocationCandidateVariant;
}

const pickVariant = (
  test: AllocationCandidateTest,
  visitorId: string,
  knownMap: Readonly<Record<string, string>>,
  fallbackRng: (() => number) | undefined
): PickedVariant | null => {
  const [first] = test.variants;

  if (first === undefined) {
    return null;
  }

  if (test.mode === "winner") {
    return { source: "winner", variant: first };
  }

  const knownId = Object.hasOwn(knownMap, test.id)
    ? knownMap[test.id]
    : undefined;

  const known = test.variants.find((variant) => variant.id === knownId);

  if (known !== undefined) {
    return { source: "sticky_client", variant: known };
  }

  const sticky = visitorId.length > 0;

  const ranked = thompsonRank(
    test.variants.map((variant) => ({
      conversions: variant.conversions,
      impressions: variant.impressions,
      variantId: variant.id,
    })),
    sticky ? seededRng(`${visitorId}:${test.id}`) : fallbackRng
  );

  const top = test.variants.find(
    (variant) => variant.id === ranked[0]?.variantId
  );

  return {
    source: sticky ? "sticky_hash" : "fresh_sample",
    variant: top ?? first,
  };
};

export const allocateFromSnapshot = (
  snapshot: AllocationCandidateSnapshot,
  visitorId: string,
  knownMap: Readonly<Record<string, string>>,
  fallbackRng?: () => number
): readonly AllocationRow[] => {
  const { domainId, runId } = snapshot;

  if (snapshot.killSwitchActive || runId === null || domainId === null) {
    return [];
  }

  return snapshot.tests.flatMap((test): readonly AllocationRow[] => {
    const picked = pickVariant(test, visitorId, knownMap, fallbackRng);

    if (picked === null) {
      return [];
    }

    return [
      {
        allocationSource: picked.source,
        changes: picked.variant.changes,
        css: picked.variant.css,
        domainId,
        isControl: picked.variant.isControl,
        js: picked.variant.js,
        key: picked.variant.key,
        runId,
        selector: test.selector,
        testId: test.id,
        variantId: picked.variant.id,
      },
    ];
  });
};

export const MAX_EVENT_BODY_BYTES = 65_536;

const MAX_EVENT_REVENUE = 1_000_000;

export const EventIngestSchema = Schema.Struct({
  event_type: AnalyticsEventTypeSchema,
  page_url: Schema.NonEmptyString,
  referrer: Schema.optionalKey(Schema.NullOr(Schema.String)),
  revenue: Schema.optionalKey(Schema.Number),
  session_id: Schema.NonEmptyString,
  test_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  user_agent: Schema.optionalKey(Schema.NullOr(Schema.String)),
  variant_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  visitor_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

export type EventIngest = typeof EventIngestSchema.Type;

export type EventIngestResult =
  | { readonly kind: "accepted"; readonly event: EventIngest }
  | { readonly kind: "ignored_bot" }
  | { readonly kind: "invalid_json" }
  | { readonly kind: "invalid_payload" }
  | { readonly kind: "too_large" };

const RawJson = Schema.fromJsonString(Schema.Unknown);

const hasValidRevenue = (event: EventIngest): boolean =>
  event.revenue === undefined ||
  (Number.isFinite(event.revenue) &&
    event.revenue >= 0 &&
    event.revenue <= MAX_EVENT_REVENUE);

export const validateEventIngest = (
  rawBody: string,
  headerUserAgent: string | null
): EventIngestResult => {
  if (new TextEncoder().encode(rawBody).length > MAX_EVENT_BODY_BYTES) {
    return { kind: "too_large" };
  }

  const json = Schema.decodeUnknownOption(RawJson)(rawBody);

  if (Option.isNone(json)) {
    return { kind: "invalid_json" };
  }

  const decoded = Schema.decodeUnknownOption(EventIngestSchema)(json.value);

  if (Option.isNone(decoded)) {
    return { kind: "invalid_payload" };
  }

  const event = decoded.value;

  if (normalizePageUrl(event.page_url) === null || !hasValidRevenue(event)) {
    return { kind: "invalid_payload" };
  }

  const userAgent = headerUserAgent ?? event.user_agent ?? null;

  if (event.event_type !== "bounce" && isBotUserAgent(userAgent)) {
    return { kind: "ignored_bot" };
  }

  return { event, kind: "accepted" };
};
