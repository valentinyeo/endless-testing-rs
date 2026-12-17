import { Cause, Effect, Match, Schema } from "effect";
import effectUiAssetManifest from "virtual:effect-ui-assets";

import type { PlanPropsValue } from "./client/plan/model.js";
import {
  canManageSite,
  canManageTest,
  createCloudflareEdgeApiDeps,
  launchExperiment,
  loadLiveDashboardProps,
  promoteExperimentWinner,
  registerSiteDomain,
  runScheduledEvaluation,
  setDomainPaused,
  stopExperiment,
} from "./server/cloudflare-env.js";
import type {
  CloudflareWorkerEnv,
  DashboardViewer,
} from "./server/cloudflare-env.js";
import {
  buildSessionCookie,
  clearSessionCookie,
  isAuthEnforced,
  renderLoginDocument,
  requestLoginCode,
  resolveSession,
  revokeSession,
  verifyLoginCode,
} from "./server/dashboard-auth.js";
import type {
  AuthenticatedSession,
  LoginDocumentOptions,
} from "./server/dashboard-auth.js";
import { renderDashboardDocument } from "./server/dashboard-page.js";
import { renderDocsDocument } from "./server/docs-page.js";
import { EffectUiAssets } from "./server/document.js";
import { handleEdgeApiRequest } from "./server/edge-api.js";
import { resolveRouteKind } from "./server/host-routing.js";
import { renderPlanDocument } from "./server/plan-page.js";
import { planProps } from "./server/plan-summary.js";
import { securityHeaders } from "./server/security.js";
import {
  applyStripeWebhookEvent,
  createTrialCheckoutSession,
} from "./server/stripe-billing.js";
import type { BillingInterval } from "./server/stripe-billing.js";
import {
  isSafePublicAuditUrl,
  runLiveUrlAudit,
  verifyLiveSnippet,
} from "./server/url-audit.js";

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

const AUTH_REQUIRED_BODY = JSON.stringify({ error: "authentication required" });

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

const jsonResponse = (body: string, status: number) =>
  new Response(body, {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
    status,
  });

const loginResponse = (options: LoginDocumentOptions, status: number) =>
  new Response(renderLoginDocument(effectUiAssets["plan-effect-ui"], options), {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
    },
    status,
  });

const redirectWithCookie = (location: string, cookie: string) =>
  new Response(null, {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      Location: location,
      "Set-Cookie": cookie,
    },
    status: 303,
  });

const redirectToLogin = () =>
  new Response(null, {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      Location: "/login",
    },
    status: 302,
  });

const redirectToExternal = (location: string) =>
  new Response(null, {
    headers: {
      ...securityHeaders,
      "Cache-Control": "no-store",
      Location: location,
    },
    status: 303,
  });

const parseBillingInterval = (raw: string | null): BillingInterval =>
  raw?.trim().toLowerCase() === "monthly" ? "monthly" : "annual";

const canRunAction = (
  env: CloudflareWorkerEnv | null,
  pathname: string,
  body: URLSearchParams,
  session: AuthenticatedSession
): Effect.Effect<boolean> => {
  const site = body.get("site") ?? "";
  const testId = body.get("testId") ?? "";

  return Match.value(pathname).pipe(
    Match.when("/app/actions/pause", () => canManageSite(env, site, session)),
    Match.when("/app/actions/launch", () => canManageSite(env, site, session)),
    Match.when("/app/actions/verify-snippet", () =>
      canManageSite(env, site, session)
    ),
    Match.when("/app/actions/stop", () => canManageTest(env, testId, session)),
    Match.when("/app/actions/promote", () =>
      canManageTest(env, testId, session)
    ),
    Match.orElse(() => Effect.succeed(true))
  );
};

const authResponse = Effect.fn("website.auth")(function* authResponse(
  request: Request,
  env: CloudflareWorkerEnv | null,
  url: URL,
  pathname: string
) {
  const isRead = request.method === "GET" || request.method === "HEAD";

  if (pathname === "/login" && isRead) {
    return loginResponse({}, 200);
  }

  if (request.method !== "POST" || !pathname.startsWith("/auth/")) {
    return null;
  }

  if (!isSameOrigin(request, url)) {
    return textResponse("Forbidden", 403);
  }

  if (pathname === "/auth/logout") {
    yield* revokeSession(request, env);

    return redirectWithCookie("/login", clearSessionCookie());
  }

  const body = new URLSearchParams(yield* Effect.promise(() => request.text()));

  const email = body.get("email") ?? "";

  if (pathname === "/auth/request-code") {
    const result = yield* requestLoginCode(env, email);

    if (!result.delivered) {
      return loginResponse({ email, error: result.message }, 400);
    }

    return loginResponse({ email, notice: result.message, step: "code" }, 200);
  }

  if (pathname === "/auth/verify-code") {
    const session = yield* verifyLoginCode(env, email, body.get("code") ?? "");

    if (session === null) {
      return loginResponse({ email, error: "Invalid or expired code." }, 401);
    }

    return redirectWithCookie("/app", buildSessionCookie(session.token));
  }

  return textResponse("Not found", 404);
});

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

const handlePauseAction = Effect.fn("website.pauseAction")(
  function* handlePauseAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams
  ) {
    const site = body.get("site") ?? "";
    const paused = body.get("paused") === "true";
    const updated = yield* setDomainPaused(env, site, paused);
    let notice = "";

    if (updated) {
      notice = paused ? "paused" : "resumed";
    }

    return redirectToApp(site, notice);
  }
);

const handleStopAction = Effect.fn("website.stopAction")(
  function* handleStopAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams
  ) {
    const site = body.get("site") ?? "";
    const testId = body.get("testId") ?? "";
    const stopped = yield* stopExperiment(env, testId, site);
    let notice = "";

    if (stopped) {
      notice = "stopped";
    }

    return redirectToApp(site, notice);
  }
);

const handlePromoteAction = Effect.fn("website.promoteAction")(
  function* handlePromoteAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams
  ) {
    const site = body.get("site") ?? "";
    const testId = body.get("testId") ?? "";
    const promoted = yield* promoteExperimentWinner(env, testId, site);
    let notice = "";

    if (promoted) {
      notice = "promoted";
    }

    return redirectToApp(site, notice);
  }
);

const handleSiteAction = Effect.fn("website.siteAction")(
  function* handleSiteAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams,
    session: AuthenticatedSession | null
  ) {
    const site = body.get("site") ?? "";
    const rawSite = body.get("site-url") ?? site;
    const ownerId = session?.userId ?? null;
    const hostname = yield* registerSiteDomain(env, rawSite, ownerId);

    if (hostname === null) {
      return redirectToApp(site, "");
    }

    return redirectToApp(hostname, "added");
  }
);

const handleLaunchAction = Effect.fn("website.launchAction")(
  function* handleLaunchAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams,
    session: AuthenticatedSession | null
  ) {
    const site = body.get("site") ?? "";

    const viewer: DashboardViewer | null =
      session === null
        ? null
        : { isAdmin: session.isAdmin, userId: session.userId };

    const launched = yield* launchExperiment(
      env,
      {
        originalCopy: body.get("originalCopy") ?? "",
        path: body.get("path") ?? "/",
        selector: body.get("selector") ?? "",
        siteHost: site,
        title: body.get("title") ?? "",
        variantCopy: body.get("variantCopy") ?? "",
      },
      viewer
    );

    return redirectToApp(site, launched ? "launched" : "");
  }
);

const handleVerifySnippetAction = Effect.fn("website.verifySnippetAction")(
  function* handleVerifySnippetAction(body: URLSearchParams) {
    const site = body.get("site") ?? "";
    const verified = yield* verifyLiveSnippet(site);
    const notice = verified ? "snippet_ok" : "snippet_missing";

    return redirectToApp(site, notice);
  }
);

const handleCheckoutAction = Effect.fn("website.checkoutAction")(
  function* handleCheckoutAction(
    env: CloudflareWorkerEnv | null,
    body: URLSearchParams,
    session: AuthenticatedSession | null,
    origin: string
  ) {
    if (session === null) {
      return jsonResponse(AUTH_REQUIRED_BODY, 401);
    }

    const site = body.get("site") ?? "";
    const billing = parseBillingInterval(body.get("billing"));

    const checkoutUrl = yield* createTrialCheckoutSession(env, {
      billing,
      email: session.email,
      origin,
      userId: session.userId,
    });

    if (checkoutUrl === null) {
      return redirectToApp(site, "billing_unconfigured");
    }

    return redirectToExternal(checkoutUrl);
  }
);

const runDashboardAction = (
  env: CloudflareWorkerEnv | null,
  pathname: string,
  body: URLSearchParams,
  session: AuthenticatedSession | null,
  origin: string
): Effect.Effect<Response> =>
  Match.value(pathname).pipe(
    Match.when("/app/actions/pause", () => handlePauseAction(env, body)),
    Match.when("/app/actions/stop", () => handleStopAction(env, body)),
    Match.when("/app/actions/promote", () => handlePromoteAction(env, body)),
    Match.when("/app/actions/site", () => handleSiteAction(env, body, session)),
    Match.when("/app/actions/launch", () =>
      handleLaunchAction(env, body, session)
    ),
    Match.when("/app/actions/verify-snippet", () =>
      handleVerifySnippetAction(body)
    ),
    Match.when("/app/actions/checkout", () =>
      handleCheckoutAction(env, body, session, origin)
    ),
    Match.orElse(() => Effect.succeed(textResponse("Not found", 404)))
  );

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

  const enforced = isAuthEnforced(env);
  const requiresSession = enforced || pathname === "/app/actions/checkout";
  const session = requiresSession ? yield* resolveSession(request, env) : null;

  if (requiresSession && session === null) {
    return jsonResponse(AUTH_REQUIRED_BODY, 401);
  }

  const body = new URLSearchParams(yield* Effect.promise(() => request.text()));

  if (session !== null) {
    const allowed = yield* canRunAction(env, pathname, body, session);

    if (!allowed) {
      return textResponse("Forbidden", 403);
    }
  }

  return yield* runDashboardAction(env, pathname, body, session, url.origin);
});

const billingWebhookResponse = Effect.fn("website.billingWebhook")(
  function* billingWebhookResponse(
    request: Request,
    env: CloudflareWorkerEnv | null,
    pathname: string
  ) {
    if (pathname !== "/api/billing/webhook") {
      return null;
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        headers: { ...securityHeaders, Allow: "POST" },
        status: 405,
      });
    }

    const rawPayload = yield* Effect.promise(() => request.text());
    const signatureHeader = request.headers.get("Stripe-Signature") ?? "";

    const result = yield* applyStripeWebhookEvent(
      env,
      rawPayload,
      signatureHeader
    );

    if (result.status === 400) {
      return jsonResponse(JSON.stringify({ error: "invalid signature" }), 400);
    }

    if (result.status === 500) {
      return jsonResponse(
        JSON.stringify({ error: "webhook processing failed" }),
        500
      );
    }

    return jsonResponse(
      JSON.stringify({ handled: result.handled, ok: true }),
      200
    );
  }
);

const dispatchNonPageRequest = Effect.fn("website.dispatchNonPage")(
  function* dispatchNonPageRequest(
    request: Request,
    env: CloudflareWorkerEnv | null,
    url: URL,
    pathname: string
  ) {
    const billingWebhook = yield* billingWebhookResponse(
      request,
      env,
      pathname
    );

    if (billingWebhook !== null) {
      return billingWebhook;
    }

    const edgeDeps = createCloudflareEdgeApiDeps(env);
    const apiResponse = yield* handleEdgeApiRequest(request, edgeDeps);

    if (apiResponse !== null) {
      return apiResponse;
    }

    const auth = yield* authResponse(request, env, url, pathname);

    if (auth !== null) {
      return auth;
    }

    return yield* actionResponse(request, env, url, pathname);
  }
);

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

  const dispatched = yield* dispatchNonPageRequest(request, env, url, pathname);

  if (dispatched !== null) {
    return dispatched;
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
    let viewer: DashboardViewer | null = null;

    if (isAuthEnforced(env)) {
      const session = yield* resolveSession(request, env);

      if (session === null) {
        return redirectToLogin();
      }

      viewer = { isAdmin: session.isAdmin, userId: session.userId };
    }

    const liveProps = yield* loadLiveDashboardProps(
      env,
      searchParams.get("site"),
      searchParams.get("notice"),
      viewer
    );

    const html = yield* renderDashboardDocument(
      effectUiAssets["dashboard-effect-ui"],
      liveProps
    );

    return new Response(request.method === "HEAD" ? null : html, {
      headers: {
        ...securityHeaders,
        "Cache-Control": "no-store",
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
