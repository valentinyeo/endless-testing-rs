import { Cause, Effect, Schema } from "effect";
import effectUiAssetManifest from "virtual:effect-ui-assets";

import type { PlanPropsValue } from "./client/plan/model.js";
import {
  createCloudflareEdgeApiDeps,
  loadLiveDashboardProps,
  promoteExperimentWinner,
  registerSiteDomain,
  runScheduledEvaluation,
  setDomainPaused,
  stopExperiment,
} from "./server/cloudflare-env.js";
import type { CloudflareWorkerEnv } from "./server/cloudflare-env.js";
import { renderDashboardDocument } from "./server/dashboard-page.js";
import { renderDocsDocument } from "./server/docs-page.js";
import { EffectUiAssets } from "./server/document.js";
import { handleEdgeApiRequest } from "./server/edge-api.js";
import { resolveRouteKind } from "./server/host-routing.js";
import { renderPlanDocument } from "./server/plan-page.js";
import { planProps } from "./server/plan-summary.js";
import { securityHeaders } from "./server/security.js";
import { isSafePublicAuditUrl, runLiveUrlAudit } from "./server/url-audit.js";

export const prerenderPaths = ["/", "/app", "/docs"];

export interface CloudflareScheduledEvent {
  readonly cron?: string;
  readonly scheduledTime?: number;
}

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

const isSameOrigin = (request: Request, url: URL): boolean => {
  const origin = request.headers.get("Origin");

  if (origin !== null) {
    return origin === url.origin;
  }

  const referer = request.headers.get("Referer");

  if (referer === null || !URL.canParse(referer)) {
    return true;
  }

  return new URL(referer).origin === url.origin;
};

const redirectToApp = (site: string, notice: string) => {
  const params = new URLSearchParams();

  if (site.length > 0) {
    params.set("site", site);
  }

  if (notice.length > 0) {
    params.set("notice", notice);
  }

  const query = params.toString();
  let location = "/app";

  if (query.length > 0) {
    location = `/app?${query}`;
  }

  return new Response(null, {
    headers: { ...securityHeaders, Location: location },
    status: 303,
  });
};

const actionResponse = Effect.fn("website.action")(function* actionResponse(
  request: Request,
  env: CloudflareWorkerEnv | null,
  url: URL,
  pathname: string
) {
  if (request.method !== "POST" || !pathname.startsWith("/app/actions/")) {
    return null;
  }

  if (!isSameOrigin(request, url)) {
    return textResponse("Forbidden", 403);
  }

  const body = new URLSearchParams(yield* Effect.promise(() => request.text()));

  const site = body.get("site") ?? "";

  if (pathname === "/app/actions/pause") {
    const paused = body.get("paused") === "true";
    const updated = yield* setDomainPaused(env, site, paused);
    let notice = "";

    if (updated) {
      notice = paused ? "paused" : "resumed";
    }

    return redirectToApp(site, notice);
  }

  if (pathname === "/app/actions/stop") {
    const testId = body.get("testId") ?? "";
    const stopped = yield* stopExperiment(env, testId, site);
    let notice = "";

    if (stopped) {
      notice = "stopped";
    }

    return redirectToApp(site, notice);
  }

  if (pathname === "/app/actions/promote") {
    const testId = body.get("testId") ?? "";
    const promoted = yield* promoteExperimentWinner(env, testId, site);
    let notice = "";

    if (promoted) {
      notice = "promoted";
    }

    return redirectToApp(site, notice);
  }

  if (pathname === "/app/actions/site") {
    const rawSite = body.get("site-url") ?? site;
    const hostname = yield* registerSiteDomain(env, rawSite);

    if (hostname === null) {
      return redirectToApp(site, "");
    }

    return redirectToApp(hostname, "added");
  }

  return textResponse("Not found", 404);
});

const respond = Effect.fn("website.respond")(function* respond(
  request: Request,
  env: CloudflareWorkerEnv | null
) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;

  const host = url.hostname.toLowerCase();
  const routeKind = resolveRouteKind(host, pathname);
  const isHomeRoute = routeKind === "home";
  const isDashboardRoute = routeKind === "dashboard";
  const isDocsRoute = routeKind === "docs";

  const edgeDeps = createCloudflareEdgeApiDeps(env);
  const apiResponse = yield* handleEdgeApiRequest(request, edgeDeps);

  if (apiResponse !== null) {
    return apiResponse;
  }

  const action = yield* actionResponse(request, env, url, pathname);

  if (action !== null) {
    return action;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Website pages accept GET or HEAD", {
      headers: { ...securityHeaders, Allow: "GET, HEAD" },
      status: 405,
    });
  }

  if (isHomeRoute) {
    const auditParam = searchParams.get("audit");
    let props: PlanPropsValue = planProps;

    if (auditParam !== null && auditParam.length > 0) {
      const safeUrl = isSafePublicAuditUrl(auditParam);

      if (safeUrl === null) {
        props = {
          ...planProps,
          auditError: "Enter a public http or https URL.",
        };
      } else {
        const report = yield* runLiveUrlAudit(safeUrl);

        props =
          report === null
            ? {
                ...planProps,
                auditError: "Could not read that public page.",
              }
            : {
                ...planProps,
                auditProposals: report.proposals,
                auditUrl: report.url,
              };
      }
    }

    const html = yield* renderPlanDocument(
      effectUiAssets["plan-effect-ui"],
      props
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

  if (isDashboardRoute) {
    const liveProps = yield* loadLiveDashboardProps(
      env,
      searchParams.get("site"),
      searchParams.get("notice")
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

  if (isDocsRoute) {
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

export const handleRequest = (request: Request, env?: CloudflareWorkerEnv) =>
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

export const handleScheduled = (
  _event: CloudflareScheduledEvent,
  env?: CloudflareWorkerEnv
) => Effect.runPromise(runScheduledEvaluation(env ?? null));

export default { fetch: handleRequest, scheduled: handleScheduled };
