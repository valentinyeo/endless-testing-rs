import {
  allocateFromSnapshot,
  normalizePageUrl,
  parseKnownAllocations,
  validateEventIngest,
} from "@endless-testing/core/allocations";
import type {
  AllocationCandidateSnapshot,
  EventIngest,
} from "@endless-testing/core/allocations";
import { DateTime, Effect } from "effect";

import { EDGE_SDK_BODY } from "./edge-sdk.js";
import { securityHeaders } from "./security.js";
import { isSafePublicAuditUrl, runLiveUrlAudit } from "./url-audit.js";
import type { UrlAuditReport } from "./url-audit.js";

export interface BakeDiffExport {
  readonly bakeDiff: string;
  readonly confidencePct: number;
  readonly originalCopy: string;
  readonly testId: string;
  readonly title: string;
  readonly variantCopy: string;
}

export interface EdgeApiDeps {
  readonly auditUrl?: (rawUrl: string) => Effect.Effect<UrlAuditReport | null>;
  readonly getBakeDiff?: (
    testId: string
  ) => Effect.Effect<BakeDiffExport | null>;
  readonly getSnapshot: (
    canonicalUrl: string
  ) => Effect.Effect<AllocationCandidateSnapshot | null>;
  readonly nowIso: () => Effect.Effect<string>;
  readonly recordEvent: (event: EventIngest) => Effect.Effect<void>;
  readonly sdkBody: string;
}

export const defaultEdgeApiDeps: EdgeApiDeps = {
  auditUrl: (rawUrl) => runLiveUrlAudit(rawUrl),
  getSnapshot: () => Effect.succeed(null),
  nowIso: () => DateTime.now.pipe(Effect.map(DateTime.formatIso)),
  recordEvent: () => Effect.void,
  sdkBody: EDGE_SDK_BODY,
};

const corsOrigin = { "Access-Control-Allow-Origin": "*" };

const preflightHeaders = {
  ...corsOrigin,
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};

const jsonText = (body: string, status: number) =>
  new Response(body, {
    headers: {
      ...securityHeaders,
      ...corsOrigin,
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
    status,
  });

const errorResponse = (message: string, status: number) =>
  jsonText(JSON.stringify({ error: message }), status);

const sdkResponse = (body: string | null) =>
  new Response(body, {
    headers: {
      ...securityHeaders,
      ...corsOrigin,
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Content-Type": "application/javascript; charset=utf-8",
    },
    status: 200,
  });

const healthHeadResponse = () =>
  new Response(null, {
    headers: {
      ...securityHeaders,
      ...corsOrigin,
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
    status: 200,
  });

const allocationsResponse = Effect.fn("edgeApi.allocations")(
  function* allocationsResponse(request: Request, deps: EdgeApiDeps) {
    const { searchParams } = new URL(request.url);
    const rawUrl = searchParams.get("url");

    if (rawUrl === null || rawUrl.length === 0) {
      return errorResponse("url required", 400);
    }

    const canonical = normalizePageUrl(rawUrl);

    if (canonical === null) {
      return errorResponse("invalid url", 400);
    }

    const snapshot = yield* deps.getSnapshot(canonical);

    if (snapshot === null) {
      return jsonText("[]", 200);
    }

    const rows = allocateFromSnapshot(
      snapshot,
      searchParams.get("vid") ?? "",
      parseKnownAllocations(searchParams.get("known") ?? "")
    );

    return jsonText(JSON.stringify(rows), 200);
  }
);

const eventResponse = Effect.fn("edgeApi.event")(function* eventResponse(
  request: Request,
  deps: EdgeApiDeps
) {
  const body = yield* Effect.promise(() => request.text());
  const result = validateEventIngest(body, request.headers.get("user-agent"));

  if (result.kind === "too_large") {
    return errorResponse("payload too large", 413);
  }

  if (result.kind === "invalid_json") {
    return errorResponse("invalid json", 400);
  }

  if (result.kind === "invalid_payload") {
    return errorResponse("invalid payload", 400);
  }

  if (result.kind === "ignored_bot") {
    return jsonText(JSON.stringify({ ignored: "bot", ok: true }), 200);
  }

  yield* deps.recordEvent(result.event);

  return jsonText(JSON.stringify({ ok: true }), 200);
});

const runAudit = (
  deps: EdgeApiDeps,
  safeUrl: string
): Effect.Effect<UrlAuditReport | null> => {
  const audit = deps.auditUrl;

  if (audit === undefined) {
    return runLiveUrlAudit(safeUrl);
  }

  return audit(safeUrl);
};

const auditResponse = Effect.fn("edgeApi.audit")(function* auditResponse(
  request: Request,
  deps: EdgeApiDeps
) {
  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get("url");

  if (rawUrl === null || rawUrl.length === 0) {
    return errorResponse("url required", 400);
  }

  const safeUrl = isSafePublicAuditUrl(rawUrl);

  if (safeUrl === null) {
    return errorResponse("invalid or private url", 400);
  }

  const report = yield* runAudit(deps, safeUrl);

  if (report === null) {
    return errorResponse("fetch failed", 502);
  }

  return jsonText(JSON.stringify({ ok: true, ...report }), 200);
});

const bakeDiffResponse = Effect.fn("edgeApi.bakeDiff")(
  function* bakeDiffResponse(request: Request, deps: EdgeApiDeps) {
    const { searchParams } = new URL(request.url);
    const testId = searchParams.get("testId");

    if (testId === null || testId.length === 0) {
      return errorResponse("testId required", 400);
    }

    const load = deps.getBakeDiff;

    if (load === undefined) {
      return errorResponse("test not found", 404);
    }

    const diff = yield* load(testId);

    if (diff === null) {
      return errorResponse("test not found", 404);
    }

    return jsonText(JSON.stringify({ ok: true, ...diff }), 200);
  }
);

export const handleEdgeApiRequest = Effect.fn("edgeApi.handle")(
  function* handleEdgeApiRequest(
    request: Request,
    deps: EdgeApiDeps = defaultEdgeApiDeps
  ) {
    const { pathname } = new URL(request.url);

    if (!pathname.startsWith("/api/")) {
      return null;
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: preflightHeaders, status: 204 });
    }

    if (
      (request.method === "GET" || request.method === "HEAD") &&
      pathname === "/api/health"
    ) {
      if (request.method === "HEAD") {
        return healthHeadResponse();
      }

      const timestamp = yield* deps.nowIso();

      return jsonText(
        JSON.stringify({
          ok: true,
          runtime: "cloudflare-workers",
          service: "endlesstesting-api",
          timestamp,
        }),
        200
      );
    }

    if (
      (request.method === "GET" || request.method === "HEAD") &&
      pathname === "/api/sdk.js"
    ) {
      return sdkResponse(request.method === "HEAD" ? null : deps.sdkBody);
    }

    if (
      request.method === "GET" &&
      pathname === "/api/tests/by-url-allocations"
    ) {
      return yield* allocationsResponse(request, deps);
    }

    if (request.method === "GET" && pathname === "/api/audit") {
      return yield* auditResponse(request, deps);
    }

    if (request.method === "GET" && pathname === "/api/tests/bake-diff") {
      return yield* bakeDiffResponse(request, deps);
    }

    if (request.method === "POST" && pathname === "/api/events") {
      return yield* eventResponse(request, deps);
    }

    return errorResponse("not found", 404);
  }
);
