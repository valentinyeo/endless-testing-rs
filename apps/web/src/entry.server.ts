import { Cause, Effect, Schema } from "effect";
import effectUiAssetManifest from "virtual:effect-ui-assets";

import {
  createCloudflareEdgeApiDeps,
  loadLiveDashboardProps,
} from "./server/cloudflare-env.js";
import type { CloudflareWorkerEnv } from "./server/cloudflare-env.js";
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
  request: Request,
  env: CloudflareWorkerEnv | null
) {
  const { pathname, searchParams } = new URL(request.url);

  const edgeDeps = createCloudflareEdgeApiDeps(env);
  const apiResponse = yield* handleEdgeApiRequest(request, edgeDeps);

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
    const liveProps = yield* loadLiveDashboardProps(
      env,
      searchParams.get("site")
    );

    const html = yield* renderDashboardDocument(
      effectUiAssets["dashboard-effect-ui"],
      liveProps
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

export const handleRequest = (
  request: Request,
  env?: CloudflareWorkerEnv
) =>
  Effect.runPromise(
    respond(request, env ?? null).pipe(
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
