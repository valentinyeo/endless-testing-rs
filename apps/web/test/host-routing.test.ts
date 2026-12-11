import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { handleRequest } from "../src/entry.server.js";
import { resolveRouteKind } from "../src/server/host-routing.js";

const productionHosts = [
  "endlesstesting.ai",
  "dash.endlesstesting.ai",
  "admin.endlesstesting.ai",
  "docs.endlesstesting.ai",
  "api.endlesstesting.ai",
  "appbe.endlesstesting.ai",
];

const rootRoutes = [
  { expected: "home", host: "endlesstesting.ai" },
  { expected: "dashboard", host: "dash.endlesstesting.ai" },
  { expected: "dashboard", host: "admin.endlesstesting.ai" },
  { expected: "docs", host: "docs.endlesstesting.ai" },
  { expected: "home", host: "api.endlesstesting.ai" },
  { expected: "home", host: "appbe.endlesstesting.ai" },
];

it("the root renders the plan except on the dashboard and docs hosts", () => {
  for (const { expected, host } of rootRoutes) {
    expect(resolveRouteKind(host, "/")).toBe(expected);
  }
});

it("every production host serves the dashboard at /app", () => {
  for (const host of productionHosts) {
    expect(resolveRouteKind(host, "/app")).toBe("dashboard");
  }
});

it("every production host serves docs at /docs", () => {
  for (const host of productionHosts) {
    expect(resolveRouteKind(host, "/docs")).toBe("docs");
  }
});

it("every production host reports other paths as not found", () => {
  for (const host of productionHosts) {
    expect(resolveRouteKind(host, "/missing")).toBe("not_found");
    expect(resolveRouteKind(host, "/app/actions/pause")).toBe("not_found");
  }
});

it("host matching ignores case", () => {
  expect(resolveRouteKind("DASH.ENDLESSTESTING.AI", "/")).toBe("dashboard");
  expect(resolveRouteKind("Docs.EndlessTesting.ai", "/")).toBe("docs");
  expect(resolveRouteKind("ENDLESSTESTING.AI", "/")).toBe("home");
});

const page = (origin: string, path: string) =>
  Effect.gen(function* renderHostPage() {
    const response = yield* Effect.promise(() =>
      handleRequest(new Request(`${origin}${path}`))
    );

    return {
      html: yield* Effect.promise(() => response.text()),
      status: response.status,
    };
  });

it.effect("the worker renders each host's root from that host", () =>
  Effect.gen(function* hostRoots() {
    const dash = yield* page("https://dash.endlesstesting.ai", "/");
    const admin = yield* page("https://admin.endlesstesting.ai", "/");
    const docs = yield* page("https://docs.endlesstesting.ai", "/");
    const home = yield* page("https://endlesstesting.ai", "/");

    expect(dash.status).toBe(200);
    expect(admin.status).toBe(200);
    expect(docs.status).toBe(200);
    expect(home.status).toBe(200);

    expect(dash.html).toContain("Overview");
    expect(admin.html).toContain("Overview");
    expect(docs.html).toContain("Thompson Sampling");
    expect(home.html).toContain("$249/mo");
  })
);
