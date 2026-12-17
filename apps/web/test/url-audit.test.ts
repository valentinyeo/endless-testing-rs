import { expect, it } from "@effect/vitest";
import { validateCandidateVariant } from "@endless-testing/core/autonomous";
import { Effect } from "effect";

import {
  defaultEdgeApiDeps,
  handleEdgeApiRequest,
} from "../src/server/edge-api.js";
import type { EdgeApiDeps } from "../src/server/edge-api.js";
import {
  auditHtmlDocument,
  isSafePublicAuditUrl,
  verifyLiveSnippet,
} from "../src/server/url-audit.js";
import type { UrlAuditReport } from "../src/server/url-audit.js";

const origin = "https://edge.test";

const valentineHtml = [
  "<!doctype html><html><head>",
  "<title>Valentine Yeo - Ship more A/B tests, faster.</title>",
  "</head><body><header>",
  '<h1 class="hero">Ship more A/B tests, <span>faster.</span></h1>',
  "</header><main>",
  '<a class="btn btn-primary" href="/signup">Book a free call today</a>',
  "</main></body></html>",
].join("");

const report: UrlAuditReport = auditHtmlDocument(
  "https://valentinyeo.com/",
  valentineHtml
);

const auditDeps = (
  auditUrl: (rawUrl: string) => Effect.Effect<UrlAuditReport | null>
): EdgeApiDeps => ({ ...defaultEdgeApiDeps, auditUrl });

const bakeDiff = {
  bakeDiff: "- Start testing free\n+ Start testing free today",
  confidencePct: 96,
  originalCopy: "Start testing free",
  testId: "test-1",
  title: "Hero headline",
  variantCopy: "Start testing free today",
};

const call = Effect.fn("test.call")(function* call(
  path: string,
  deps: EdgeApiDeps
) {
  const response = yield* handleEdgeApiRequest(
    new Request(`${origin}${path}`),
    deps
  );

  if (response === null) {
    return yield* Effect.die("edge api returned no response");
  }

  return response;
});

it.effect(
  "the audit guard rejects private, loopback and non-http targets",
  () =>
    Effect.sync(() => {
      for (const rawUrl of [
        "http://localhost",
        "http://127.0.0.1",
        "http://192.168.1.1",
        "http://10.0.0.1",
        "http://169.254.169.254",
        "ftp://example.com",
      ]) {
        expect(isSafePublicAuditUrl(rawUrl)).toBeNull();
      }

      expect(isSafePublicAuditUrl("https://valentinyeo.com/")).toBe(
        "https://valentinyeo.com/"
      );
    })
);

it.effect("the audit extracts real hero and CTA copy into safe proposals", () =>
  Effect.sync(() => {
    expect(report.title).toContain("Ship more A/B tests, faster.");
    expect(report.headline).toBe("Ship more A/B tests, faster.");
    expect(report.primaryCta).toBe("Book a free call today");
    expect(report.proposals).toHaveLength(2);

    for (const proposal of report.proposals) {
      expect(proposal.safe).toBe(true);
      expect(proposal.variantCopy).not.toBe(proposal.originalCopy);

      const result = validateCandidateVariant(
        {
          changes: [
            {
              applyTiming: "immediate",
              changeType: "text",
              enabled: true,
              innerHtml: proposal.variantCopy,
              once: true,
              selector: proposal.selector,
              selectorType: "css",
              sortOrder: 0,
            },
          ],
          claimSafetyFlags: [],
          claimsGrounded: true,
          clsDeltaMs: 0,
          consoleErrorCount: 0,
          copy: proposal.variantCopy,
          mobileOverflowPx: 0,
          name: proposal.element,
        },
        ["revolutionary", "game-changer", "guaranteed", "10x"],
        []
      );

      expect(result).toEqual({ passed: true, violations: [] });
    }

    expect(report.proposals[1]?.variantCopy).toBe("Get your free call");
  })
);

it.effect("GET /api/audit returns the live report for a public url", () =>
  Effect.gen(function* auditLive() {
    const response = yield* call(
      "/api/audit?url=https://valentinyeo.com/",
      auditDeps(() => Effect.succeed(report))
    );

    expect(response.status).toBe(200);

    const body = yield* Effect.promise(() => response.text());

    expect(body).toContain('"ok":true');
    expect(body).toContain("Book a free call");
  })
);

it.effect("GET /api/audit refuses a loopback url before it fetches", () =>
  Effect.gen(function* auditBlocked() {
    let called = false;

    const response = yield* call(
      "/api/audit?url=http://127.0.0.1/",
      auditDeps(() =>
        Effect.sync(() => {
          called = true;

          return report;
        })
      )
    );

    expect(response.status).toBe(400);
    expect(called).toBe(false);
  })
);

it.effect("GET /api/tests/bake-diff exports a copy-pasteable diff", () =>
  Effect.gen(function* bakeDiffExport() {
    const response = yield* call("/api/tests/bake-diff?testId=test-1", {
      ...defaultEdgeApiDeps,
      getBakeDiff: (testId) =>
        Effect.succeed(testId === "test-1" ? bakeDiff : null),
    });

    expect(response.status).toBe(200);

    const body = yield* Effect.promise(() => response.text());

    expect(body).toContain('"ok":true');
    expect(body).toContain("\\n+ Start testing free today");
  })
);

it.effect(
  "live snippet verification blocks private hosts and detects installed scripts",
  () =>
    Effect.gen(function* verifySnippet() {
      let fetched = false;

      const blocked = yield* verifyLiveSnippet("127.0.0.1", () =>
        Effect.sync(() => {
          fetched = true;

          return '<script src="https://appbe.endlesstesting.ai/api/sdk.js"></script>';
        })
      );

      const found = yield* verifyLiveSnippet("valentinyeo.com", () =>
        Effect.succeed(
          '<html><head><script async src="https://appbe.endlesstesting.ai/api/sdk.js" data-site="valentinyeo.com"></script></head></html>'
        )
      );

      const missing = yield* verifyLiveSnippet("valentinyeo.com", () =>
        Effect.succeed("<html><head><title>Plain site</title></head></html>")
      );

      expect(blocked).toBe(false);
      expect(fetched).toBe(false);
      expect(found).toBe(true);
      expect(missing).toBe(false);
    })
);
