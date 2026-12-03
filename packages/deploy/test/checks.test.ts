import { expect, it } from "@effect/vitest";
import { gateOutcome } from "@endless-testing/check-harness";
import { Effect, Schema } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { postDeployChecks } from "../src/checks.js";

it.effect.prop(
  "health requires the home page as HTML and a reachable robots.txt, and a trailing slash in the base changes nothing",
  {
    homeContentType: Schema.Literals([
      "text/html; charset=utf-8",
      "text/plain",
    ]),
    homeStatus: Schema.Literals([200, 404, 503]),
    robotsStatus: Schema.Literals([200, 404]),
    trailingSlash: Schema.Boolean,
  },
  ({ homeContentType, homeStatus, robotsStatus, trailingSlash }) =>
    Effect.gen(function* test() {
      const requests: string[] = [];

      const client = HttpClient.make((request) => {
        requests.push(request.url);

        const home = new URL(request.url).pathname === "/";

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("body", {
              headers: {
                "content-type": home ? homeContentType : "text/plain",
              },
              status: home ? homeStatus : robotsStatus,
            })
          )
        );
      });

      const results = yield* postDeployChecks(
        trailingSlash ? "https://example.test/" : "https://example.test"
      ).pipe(Effect.provideService(HttpClient.HttpClient, client));

      const outcomes = Object.fromEntries(
        results.map((result) => [result.check, gateOutcome(result)])
      );

      expect(outcomes).toStrictEqual({
        "route:/":
          homeStatus === 200 && homeContentType.startsWith("text/html")
            ? "pass"
            : "fail",
        "route:/robots.txt": robotsStatus === 200 ? "pass" : "fail",
      });
      expect(requests.toSorted()).toStrictEqual([
        "https://example.test/",
        "https://example.test/robots.txt",
      ]);
    }),
  { arbitrary: { runs: 50 } }
);
