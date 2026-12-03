import { runCheck } from "@endless-testing/check-harness";
import type { Verdict } from "@endless-testing/check-harness";
import { Clock, Effect } from "effect";
import * as HttpClient from "effect/http/HttpClient";

export const measuredCheck = <E, R>(
  check: string,
  work: Effect.Effect<boolean, E, R>
) =>
  runCheck(
    check,
    Effect.gen(function* measureBehavior() {
      const passed = yield* work;

      return {
        check,
        control: 1,
        counts: { observed: 1 },
        observedAt: yield* Clock.currentTimeMillis,
        reason: passed ? "behavior-confirmed" : "behavior-mismatch",
        ...(passed
          ? { exitCode: 0, outcome: "passed", status: "green" }
          : { exitCode: 2, outcome: "failed", status: "red" }),
      } satisfies Verdict;
    })
  );

export const postDeployChecks = Effect.fn("postDeployChecks")(
  function* postDeployChecks(base: string) {
    const client = yield* HttpClient.HttpClient;
    const url = base.replace(/\/$/u, "");

    const verdicts: Verdict[] = [
      yield* measuredCheck(
        "route:/",
        client
          .get(`${url}/`)
          .pipe(
            Effect.map(
              (response) =>
                response.status === 200 &&
                response.headers["content-type"]?.includes("text/html") ===
                  true
            )
          )
      ),
      yield* measuredCheck(
        "route:/robots.txt",
        client
          .get(`${url}/robots.txt`)
          .pipe(Effect.map((response) => response.status === 200))
      ),
    ];

    return verdicts;
  },
  Effect.scoped
);
