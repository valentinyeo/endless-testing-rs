import { expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  BOT_UA_FRAGMENTS,
  MAX_EVENT_BODY_BYTES,
  allocateFromSnapshot,
  isBotUserAgent,
  normalizePageUrl,
  parseKnownAllocations,
  seededRng,
  thompsonRank,
  validateEventIngest,
} from "../src/allocations.js";
import type {
  AllocationCandidateSnapshot,
  AllocationCandidateTest,
  AllocationCandidateVariant,
} from "../src/allocations.js";

const variant = (
  id: string,
  impressions = 0,
  conversions = 0
): AllocationCandidateVariant => ({
  changes: [],
  conversions,
  css: null,
  id,
  impressions,
  isControl: id === "control",
  js: null,
  key: id,
});

const runningTest = (testId: string): AllocationCandidateTest => ({
  id: testId,
  mode: "running",
  selector: null,
  variants: [variant("control"), variant("b"), variant("c")],
});

const snapshotOf = (
  tests: readonly AllocationCandidateTest[],
  killSwitchActive = false
): AllocationCandidateSnapshot => ({
  domainId: "domain-1",
  generatedAt: 0,
  killSwitchActive,
  runId: "run-1",
  schemaVersion: 3,
  tests,
  url: "https://shop.test/",
});

const encodeKnown = (known: Readonly<Record<string, string>>) =>
  Buffer.from(JSON.stringify(known)).toString("base64url");

const eventBody = (overrides: Readonly<Record<string, string | number>>) =>
  JSON.stringify({
    event_type: "impression",
    page_url: "https://shop.test/pricing",
    session_id: "session-1",
    ...overrides,
  });

const humanAgent = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605";

const botAgent = "Mozilla/5.0 (compatible; Googlebot/2.1)";

const chosenVariant = Schema.Literals(["control", "b", "c"]);

it.prop(
  "a client-known variant is always honoured whatever the visitor id",
  { chosen: chosenVariant, visitorId: Schema.String },
  ({ chosen, visitorId }) => {
    const rows = allocateFromSnapshot(
      snapshotOf([runningTest("t1")]),
      visitorId,
      parseKnownAllocations(encodeKnown({ t1: chosen }))
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.variantId).toBe(chosen);
    expect(rows[0]?.allocationSource).toBe("sticky_client");
  }
);

it.prop(
  "a known variant the test does not offer falls back to a hashed pick",
  { visitorId: Schema.NonEmptyString },
  ({ visitorId }) => {
    const rows = allocateFromSnapshot(
      snapshotOf([runningTest("t1")]),
      visitorId,
      { t1: "retired-variant" }
    );

    expect(rows[0]?.allocationSource).toBe("sticky_hash");
  }
);

it.prop(
  "parseKnownAllocations never throws and only returns non-empty strings",
  { encoded: Schema.String },
  ({ encoded }) => {
    const parsed = parseKnownAllocations(encoded);

    for (const value of Object.values(parsed)) {
      expect(value.length).toBeGreaterThan(0);
    }
  },
  { arbitrary: { runs: 500 } }
);

it("parseKnownAllocations drops empty and non-string values", () => {
  const encoded = Buffer.from(
    JSON.stringify({ a: "x", b: "", c: 3, d: null, e: ["y"] })
  ).toString("base64url");

  expect(parseKnownAllocations(encoded)).toEqual({ a: "x" });
  expect(parseKnownAllocations("")).toEqual({});
  expect(parseKnownAllocations("***not base64***")).toEqual({});
  expect(parseKnownAllocations("e30")).toEqual({});
});

it.prop(
  "hash allocation is deterministic for any visitor and test pair",
  { testId: Schema.NonEmptyString, visitorId: Schema.NonEmptyString },
  ({ testId, visitorId }) => {
    const snapshot = snapshotOf([runningTest(testId)]);
    const first = allocateFromSnapshot(snapshot, visitorId, {});
    const second = allocateFromSnapshot(snapshot, visitorId, {});

    expect(first).toEqual(second);
    expect(first[0]?.allocationSource).toBe("sticky_hash");
  }
);

it("an anonymous visitor is sampled fresh from the fallback rng", () => {
  const rows = allocateFromSnapshot(
    snapshotOf([runningTest("t1")]),
    "",
    {},
    seededRng("fallback")
  );

  expect(rows[0]?.allocationSource).toBe("fresh_sample");
});

it.prop(
  "the kill switch always allocates nothing",
  { chosen: chosenVariant, visitorId: Schema.String },
  ({ chosen, visitorId }) => {
    const rows = allocateFromSnapshot(
      snapshotOf([runningTest("t1")], true),
      visitorId,
      { t1: chosen }
    );

    expect(rows).toEqual([]);
  }
);

it("a snapshot without a run or domain allocates nothing", () => {
  const base = snapshotOf([runningTest("t1")]);

  expect(allocateFromSnapshot({ ...base, runId: null }, "v", {})).toEqual([]);
  expect(allocateFromSnapshot({ ...base, domainId: null }, "v", {})).toEqual(
    []
  );
});

it.prop(
  "a winner test always serves its winning variant",
  { chosen: chosenVariant, visitorId: Schema.String },
  ({ chosen, visitorId }) => {
    const test: AllocationCandidateTest = {
      ...runningTest("t1"),
      mode: "winner",
      variants: [variant("winner-variant"), variant("control")],
    };

    const rows = allocateFromSnapshot(snapshotOf([test]), visitorId, {
      t1: chosen,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]?.variantId).toBe("winner-variant");
    expect(rows[0]?.allocationSource).toBe("winner");
  }
);

it("tests without variants are skipped", () => {
  const empty: AllocationCandidateTest = { ...runningTest("t1"), variants: [] };

  expect(allocateFromSnapshot(snapshotOf([empty]), "v", {})).toEqual([]);
});

it.prop(
  "thompson scores stay inside the unit interval with no NaN",
  {
    conversions: Schema.Int.check(
      Schema.isBetween({ maximum: 1_000_000, minimum: 0 })
    ),
    extra: Schema.Int.check(
      Schema.isBetween({ maximum: 1_000_000, minimum: 0 })
    ),
    seed: Schema.String,
  },
  ({ conversions, extra, seed }) => {
    const ranked = thompsonRank(
      [
        {
          conversions,
          impressions: conversions + extra,
          variantId: "a",
        },
        { conversions: 0, impressions: 0, variantId: "b" },
      ],
      seededRng(seed)
    );

    expect(ranked).toHaveLength(2);

    for (const arm of ranked) {
      expect(Number.isNaN(arm.score)).toBe(false);
      expect(arm.score).toBeGreaterThanOrEqual(0);
      expect(arm.score).toBeLessThanOrEqual(1);
    }

    expect(ranked[0]?.score).toBeGreaterThanOrEqual(ranked[1]?.score ?? 0);
  }
);

it("a 30% arm beats a 3% arm in over 95% of seeded draws", () => {
  const draws = 200;
  let wins = 0;

  for (let draw = 0; draw < draws; draw += 1) {
    const [top] = thompsonRank(
      [
        { conversions: 30, impressions: 1000, variantId: "A" },
        { conversions: 300, impressions: 1000, variantId: "B" },
      ],
      seededRng(`draw-${draw}`)
    );

    if (top?.variantId === "B") {
      wins += 1;
    }
  }

  expect(wins / draws).toBeGreaterThan(0.95);
});

it("an untested arm still gets explored against a proven one", () => {
  let explored = 0;

  for (let draw = 0; draw < 200; draw += 1) {
    const [top] = thompsonRank(
      [
        { conversions: 5, impressions: 100, variantId: "proven" },
        { conversions: 0, impressions: 0, variantId: "fresh" },
      ],
      seededRng(`explore-${draw}`)
    );

    if (top?.variantId === "fresh") {
      explored += 1;
    }
  }

  expect(explored).toBeGreaterThan(20);
});

const hostLabel = Schema.Literals(["Shop", "shop", "STORE", "example"]);

const pathSegment = Schema.Literals(["pricing", "a/b", "Docs", "x"]);

it.prop(
  "normalizePageUrl strips query, hash and trailing slashes idempotently",
  { host: hostLabel, segment: pathSegment },
  ({ host, segment }) => {
    const normalized = normalizePageUrl(
      `HTTPS://${host}.test/${segment}///?utm=1&q=2#frag`
    );

    expect(normalized).toBe(`https://${host.toLowerCase()}.test/${segment}`);
    expect(normalizePageUrl(normalized ?? "")).toBe(normalized);
  }
);

it("normalizePageUrl keeps the root and rejects non-http urls", () => {
  expect(normalizePageUrl("https://shop.test/?a=1#b")).toBe(
    "https://shop.test/"
  );
  expect(normalizePageUrl("ftp://example.com/path")).toBeNull();
  expect(normalizePageUrl(["java", "script:alert(1)"].join(""))).toBeNull();
  expect(normalizePageUrl("not a url")).toBeNull();
});

it.prop(
  "normalizePageUrl never throws and is idempotent on arbitrary input",
  { input: Schema.String },
  ({ input }) => {
    const once = normalizePageUrl(input);

    if (once !== null) {
      expect(normalizePageUrl(once)).toBe(once);
    }
  },
  { arbitrary: { runs: 500 } }
);

it("recognises every listed bot fragment and spares humans", () => {
  expect(BOT_UA_FRAGMENTS).toHaveLength(23);

  for (const fragment of BOT_UA_FRAGMENTS) {
    expect(isBotUserAgent(`Agent ${fragment.toUpperCase()} 1.0`)).toBe(true);
  }

  expect(isBotUserAgent(humanAgent)).toBe(false);
  expect(isBotUserAgent(null)).toBe(false);
  expect(isBotUserAgent()).toBe(false);
});

it("rejects event bodies over the byte limit", () => {
  const oversized = eventBody({ referrer: "x".repeat(MAX_EVENT_BODY_BYTES) });

  expect(validateEventIngest(oversized, humanAgent)).toEqual({
    kind: "too_large",
  });
});

it("rejects malformed json and invalid payloads", () => {
  expect(validateEventIngest("{not json", humanAgent)).toEqual({
    kind: "invalid_json",
  });
  expect(validateEventIngest("[]", humanAgent)).toEqual({
    kind: "invalid_payload",
  });
  expect(
    validateEventIngest(eventBody({ event_type: "teleport" }), humanAgent)
  ).toEqual({ kind: "invalid_payload" });
  expect(
    validateEventIngest(eventBody({ page_url: "ftp://shop.test" }), humanAgent)
  ).toEqual({ kind: "invalid_payload" });
  expect(validateEventIngest(eventBody({ revenue: -1 }), humanAgent)).toEqual({
    kind: "invalid_payload",
  });
  expect(
    validateEventIngest(eventBody({ revenue: 1_000_001 }), humanAgent)
  ).toEqual({ kind: "invalid_payload" });
});

it.prop(
  "bots are ignored on every event type except bounce",
  {
    eventType: Schema.Literals([
      "impression",
      "click",
      "conversion",
      "js_error",
      "cls_spike",
    ]),
  },
  ({ eventType }) => {
    expect(
      validateEventIngest(eventBody({ event_type: eventType }), botAgent)
    ).toEqual({ kind: "ignored_bot" });
  }
);

it("accepts bot bounces and valid human events", () => {
  expect(
    validateEventIngest(eventBody({ event_type: "bounce" }), botAgent).kind
  ).toBe("accepted");

  const accepted = validateEventIngest(
    eventBody({ event_type: "conversion", revenue: 49.5 }),
    humanAgent
  );

  expect(accepted.kind).toBe("accepted");
  expect(accepted).toMatchObject({
    event: { event_type: "conversion", revenue: 49.5 },
  });
});
