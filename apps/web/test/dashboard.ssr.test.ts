import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { handleRequest } from "../src/entry.server.js";

const origin = "https://endlesstesting.ai";

const page = (path: string) =>
  Effect.gen(function* renderPage() {
    const response = yield* Effect.promise(() =>
      handleRequest(new Request(`${origin}${path}`))
    );

    return {
      html: yield* Effect.promise(() => response.text()),
      status: response.status,
    };
  });

it.effect(
  "every page renders server HTML with no client framework weight",
  () =>
    Effect.gen(function* websitePages() {
      const home = yield* page("/");
      const app = yield* page("/app");
      const docs = yield* page("/docs");

      expect(home.status).toBe(200);
      expect(app.status).toBe(200);
      expect(docs.status).toBe(200);

      expect(home.html).toContain("endlesstesting.ai");
      expect(home.html).toContain("$249/mo");
      expect(app.html).toContain("Overview");
      expect(docs.html).toContain("api.endlesstesting.ai/api/sdk.js");
      expect(docs.html).toContain("Thompson Sampling");

      for (const { html } of [home, app, docs]) {
        const source = html.toLowerCase();

        expect(source).not.toContain("fonts.googleapis.com");
        expect(source).not.toContain("recharts");
        expect(source).not.toContain("react");
      }
    })
);
