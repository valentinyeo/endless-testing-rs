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

import { securityHeaders } from "./security.js";

export interface EdgeApiDeps {
  readonly getSnapshot: (
    canonicalUrl: string
  ) => Effect.Effect<AllocationCandidateSnapshot | null>;
  readonly nowIso: () => Effect.Effect<string>;
  readonly recordEvent: (event: EventIngest) => Effect.Effect<void>;
  readonly sdkBody: string;
}

const fallbackSdkBody = [
  "(function(){",
  "var current=document.currentScript;",
  'var origin=current&&current.src?new URL(current.src).origin:"";',
  'var loader=document.createElement("script");',
  'loader.src=origin+"/sdk-headless.js";',
  "loader.async=false;",
  "document.head.appendChild(loader);",
  "})();",
].join("");

export const defaultEdgeApiDeps: EdgeApiDeps = {
  getSnapshot: () => Effect.succeed(null),
  nowIso: () => DateTime.now.pipe(Effect.map(DateTime.formatIso)),
  recordEvent: () => Effect.void,
  sdkBody: fallbackSdkBody,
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

    if (request.method === "POST" && pathname === "/api/events") {
      return yield* eventResponse(request, deps);
    }

    return errorResponse("not found", 404);
  }
);
