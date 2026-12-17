import { expect, it } from "@effect/vitest";
import type {
  AllocationCandidateSnapshot,
  AllocationCandidateTest,
  EventIngest,
} from "@endless-testing/core/allocations";
import { Effect, Schema } from "effect";

import {
  defaultEdgeApiDeps,
  handleEdgeApiRequest,
} from "../src/server/edge-api.js";
import type { EdgeApiDeps } from "../src/server/edge-api.js";

const origin = "https://edge.test";

const variant = (id: string) => ({
  changes: [],
  conversions: 0,
  css: null,
  id,
  impressions: 0,
  isControl: id === "control",
  js: null,
  key: id,
});

const runningTest: AllocationCandidateTest = {
  id: "test-1",
  mode: "running",
  selector: null,
  variants: [variant("control"), variant("bold")],
};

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
  url: "https://shop.test/pricing",
});

const depsWith = (
  snapshot: AllocationCandidateSnapshot | null,
  recorded: EventIngest[] = []
): EdgeApiDeps => ({
  getSnapshot: () => Effect.succeed(snapshot),
  nowIso: () => Effect.succeed("2026-01-01T00:00:00.000Z"),
  recordEvent: (event) =>
    Effect.sync(() => {
      recorded.push(event);
    }),
  sdkBody: "window.__sdk = true;",
});

const call = Effect.fn("test.call")(function* call(
  path: string,
  init: RequestInit,
  deps: EdgeApiDeps
) {
  const response = yield* handleEdgeApiRequest(
    new Request(`${origin}${path}`, init),
    deps
  );

  if (response === null) {
    return yield* Effect.die("edge api returned no response");
  }

  return response;
});

const Rows = Schema.Array(
  Schema.Struct({
    allocationSource: Schema.String,
    domainId: Schema.String,
    runId: Schema.String,
    testId: Schema.String,
    variantId: Schema.String,
  })
);

const rowsOf = Effect.fn("test.rows")(function* rowsOf(response: Response) {
  const text = yield* Effect.promise(() => response.text());

  return yield* Schema.decodeEffect(Schema.fromJsonString(Rows))(text);
});

const known = (value: Readonly<Record<string, string>>) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const eventInit = (body: string, userAgent = "Mozilla/5.0 Safari/605") => ({
  body,
  headers: { "user-agent": userAgent },
  method: "POST",
});

const eventBody = (eventType: string) =>
  JSON.stringify({
    event_type: eventType,
    page_url: "https://shop.test/pricing",
    session_id: "session-1",
  });

it.effect("non-api paths fall through to the website handler", () =>
  Effect.gen(function* fallsThrough() {
    const response = yield* handleEdgeApiRequest(
      new Request(`${origin}/`),
      depsWith(null)
    );

    expect(response).toBeNull();
  })
);

it.effect("health reports the service with the injected clock", () =>
  Effect.gen(function* health() {
    const response = yield* call("/api/health", {}, depsWith(null));

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(yield* Effect.promise(() => response.json())).toEqual({
      ok: true,
      runtime: "cloudflare-workers",
      service: "endlesstesting-api",
      timestamp: "2026-01-01T00:00:00.000Z",
    });
  })
);

it.effect("the sdk is served uncached as javascript with open CORS", () =>
  Effect.gen(function* sdk() {
    const response = yield* call("/api/sdk.js", {}, depsWith(null));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/javascript; charset=utf-8"
    );
    expect(response.headers.get("cache-control")).toBe(
      "no-store, no-cache, must-revalidate, proxy-revalidate"
    );
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(yield* Effect.promise(() => response.text())).toBe(
      "window.__sdk = true;"
    );
  })
);

it.effect(
  "the default sdk body is a lean single-hop edge script under 3 KB",
  () =>
    Effect.gen(function* defaultSdk() {
      const response = yield* call("/api/sdk.js", {}, defaultEdgeApiDeps);
      const body = yield* Effect.promise(() => response.text());

      expect(new TextEncoder().encode(body).length).toBeLessThan(3000);
      expect(body).toContain("by-url-allocations");
      expect(body).toContain("/api/events");
      expect(body).toContain("AB_CONFIG");
      expect(body).toContain("sendBeacon");
    })
);

it.effect("head requests answer health and sdk with empty bodies", () =>
  Effect.gen(function* headRequests() {
    const health = yield* call(
      "/api/health",
      { method: "HEAD" },
      depsWith(null)
    );

    const sdk = yield* call("/api/sdk.js", { method: "HEAD" }, depsWith(null));

    expect(health.status).toBe(200);
    expect(health.headers.get("content-type")).toBe(
      "application/json; charset=utf-8"
    );
    expect(yield* Effect.promise(() => health.text())).toBe("");
    expect(sdk.status).toBe(200);
    expect(sdk.headers.get("content-type")).toBe(
      "application/javascript; charset=utf-8"
    );
    expect(yield* Effect.promise(() => sdk.text())).toBe("");
  })
);

it.effect("preflight answers every api path with CORS headers", () =>
  Effect.gen(function* preflight() {
    const response = yield* call(
      "/api/events",
      { method: "OPTIONS" },
      depsWith(null)
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-methods")).toBe(
      "GET, HEAD, POST, OPTIONS"
    );
    expect(response.headers.get("access-control-allow-headers")).toBe(
      "Content-Type, Authorization"
    );
  })
);

it.effect("unknown api paths are a json 404", () =>
  Effect.gen(function* notFound() {
    const response = yield* call("/api/nope", {}, depsWith(null));

    expect(response.status).toBe(404);
    expect(yield* Effect.promise(() => response.json())).toEqual({
      error: "not found",
    });
  })
);

it.effect("allocations require a valid url", () =>
  Effect.gen(function* urlValidation() {
    const path = "/api/tests/by-url-allocations";
    const missing = yield* call(path, {}, depsWith(null));
    const invalid = yield* call(`${path}?url=nonsense`, {}, depsWith(null));

    expect(missing.status).toBe(400);
    expect(yield* Effect.promise(() => missing.json())).toEqual({
      error: "url required",
    });
    expect(invalid.status).toBe(400);
    expect(yield* Effect.promise(() => invalid.json())).toEqual({
      error: "invalid url",
    });
  })
);

it.effect("allocations are a flat array and hash-sticky per visitor", () =>
  Effect.gen(function* hashSticky() {
    const path = `/api/tests/by-url-allocations?url=${encodeURIComponent(
      "https://shop.test/pricing/?utm=1#top"
    )}&vid=visitor-1`;

    const deps = depsWith(snapshotOf([runningTest]));
    const first = yield* call(path, {}, deps);
    const second = yield* call(path, {}, deps);
    const rows = yield* rowsOf(first);

    expect(first.status).toBe(200);
    expect(first.headers.get("access-control-allow-origin")).toBe("*");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      allocationSource: "sticky_hash",
      domainId: "domain-1",
      runId: "run-1",
      testId: "test-1",
    });
    expect(yield* rowsOf(second)).toEqual(rows);
  })
);

it.effect("known allocations stick and anonymous visitors sample fresh", () =>
  Effect.gen(function* stickyAndFresh() {
    const base = `/api/tests/by-url-allocations?url=${encodeURIComponent(
      "https://shop.test/pricing"
    )}`;

    const deps = depsWith(snapshotOf([runningTest]));

    const sticky = yield* call(
      `${base}&vid=visitor-2&known=${known({ "test-1": "bold" })}`,
      {},
      deps
    );

    const fresh = yield* call(base, {}, deps);
    const stickyRows = yield* rowsOf(sticky);
    const freshRows = yield* rowsOf(fresh);

    expect(stickyRows[0]).toMatchObject({
      allocationSource: "sticky_client",
      variantId: "bold",
    });
    expect(freshRows[0]).toMatchObject({ allocationSource: "fresh_sample" });
  })
);

it.effect("winner tests serve the winner and the kill switch serves none", () =>
  Effect.gen(function* winnerAndKillSwitch() {
    const path = `/api/tests/by-url-allocations?url=${encodeURIComponent(
      "https://shop.test/pricing"
    )}&vid=visitor-3`;

    const winning: AllocationCandidateTest = {
      ...runningTest,
      mode: "winner",
      variants: [variant("bold"), variant("control")],
    };

    const winner = yield* call(path, {}, depsWith(snapshotOf([winning])));

    const killed = yield* call(
      path,
      {},
      depsWith(snapshotOf([runningTest], true))
    );

    const missing = yield* call(path, {}, depsWith(null));
    const winnerRows = yield* rowsOf(winner);

    expect(winnerRows[0]).toMatchObject({
      allocationSource: "winner",
      variantId: "bold",
    });
    expect(yield* Effect.promise(() => killed.json())).toEqual([]);
    expect(yield* Effect.promise(() => missing.json())).toEqual([]);
  })
);

it.effect("events reject oversized and malformed bodies", () =>
  Effect.gen(function* eventRejections() {
    const deps = depsWith(null);

    const large = yield* call(
      "/api/events",
      eventInit("x".repeat(70_000)),
      deps
    );

    const malformed = yield* call("/api/events", eventInit("{nope"), deps);

    const invalid = yield* call(
      "/api/events",
      eventInit(eventBody("teleport")),
      deps
    );

    expect(large.status).toBe(413);
    expect(malformed.status).toBe(400);
    expect(invalid.status).toBe(400);
  })
);

it.effect("events from bots are acknowledged but not recorded", () =>
  Effect.gen(function* botEvents() {
    const recorded: EventIngest[] = [];

    const response = yield* call(
      "/api/events",
      eventInit(eventBody("impression"), "Googlebot/2.1"),
      depsWith(null, recorded)
    );

    expect(response.status).toBe(200);
    expect(yield* Effect.promise(() => response.json())).toEqual({
      ignored: "bot",
      ok: true,
    });
    expect(recorded).toEqual([]);
  })
);

it.effect("valid human events are recorded once", () =>
  Effect.gen(function* humanEvents() {
    const recorded: EventIngest[] = [];

    const response = yield* call(
      "/api/events",
      eventInit(eventBody("click")),
      depsWith(null, recorded)
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(yield* Effect.promise(() => response.json())).toEqual({ ok: true });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      event_type: "click",
      session_id: "session-1",
    });
  })
);

it.effect("browser error and cls telemetry events are recorded", () =>
  Effect.gen(function* telemetryEvents() {
    const recorded: EventIngest[] = [];

    const jsError = yield* call(
      "/api/events",
      eventInit(eventBody("js_error")),
      depsWith(null, recorded)
    );

    const clsSpike = yield* call(
      "/api/events",
      eventInit(eventBody("cls_spike")),
      depsWith(null, recorded)
    );

    expect(jsError.status).toBe(200);
    expect(clsSpike.status).toBe(200);
    expect(recorded).toHaveLength(2);
    expect(recorded[0]).toMatchObject({ event_type: "js_error" });
    expect(recorded[1]).toMatchObject({ event_type: "cls_spike" });
  })
);
