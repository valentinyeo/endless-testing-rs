import { Cause, Effect, Schema } from "effect";
import effectUiAssetManifest from "virtual:effect-ui-assets";

import { renderDashboardDocument } from "./server/dashboard-page.js";
import { renderDocsDocument } from "./server/docs-page.js";
import { EffectUiAssets } from "./server/document.js";
import { handleEdgeApiRequest } from "./server/edge-api.js";
import { renderPlanDocument } from "./server/plan-page.js";
import { securityHeaders } from "./server/security.js";

export const prerenderPaths = ["/", "/app", "/docs"];

const effectUiAssets = Schema.decodeUnknownSync(
  Schema.Struct({
    "dashboard-effect-ui": EffectUiAssets,
    "plan-effect-ui": EffectUiAssets,
  })
)(effectUiAssetManifest);

const textResponse = (body: string, status: number) =>
  new Response(body, {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
    status,
  });

const respond = Effect.fn("website.respond")(function* respond(
  request: Request
) {
  const { pathname } = new URL(request.url);

  const apiResponse = yield* handleEdgeApiRequest(request);

  if (apiResponse !== null) {
    return apiResponse;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Website pages accept GET or HEAD", {
      headers: { ...securityHeaders, Allow: "GET, HEAD" },
      status: 405,
    });
  }

  if (pathname === "/") {
    const html = yield* renderPlanDocument(effectUiAssets["plan-effect-ui"]);

    return new Response(request.method === "HEAD" ? null : html, {
      headers: {
        ...securityHeaders,
        "Cache-Control": "no-cache",
        "Content-Type": "text/html; charset=utf-8",
      },
      status: 200,
    });
  }

  if (pathname === "/app") {
    const html = yield* renderDashboardDocument(
      effectUiAssets["dashboard-effect-ui"]
    );

    return new Response(request.method === "HEAD" ? null : html, {
      headers: {
        ...securityHeaders,
        "Cache-Control": "no-cache",
        "Content-Type": "text/html; charset=utf-8",
      },
      status: 200,
    });
  }

  if (pathname === "/docs") {
    const html = renderDocsDocument(effectUiAssets["plan-effect-ui"]);

    return new Response(request.method === "HEAD" ? null : html, {
      headers: {
        ...securityHeaders,
        "Cache-Control": "no-cache",
        "Content-Type": "text/html; charset=utf-8",
      },
      status: 200,
    });
  }

  return textResponse("Not found", 404);
});

const failed = () => textResponse("Website unavailable", 500);

export const handleRequest = (request: Request) =>
  Effect.runPromise(
    respond(request).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.interrupt
          : Effect.logError("Website request failed", cause).pipe(
              Effect.map(failed)
            )
      )
    )
  );

export default { fetch: handleRequest };
