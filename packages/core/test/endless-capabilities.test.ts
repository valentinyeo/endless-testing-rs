import { describe, expect, it } from "@effect/vitest";
import {
  toCommand,
  toHttpApi,
  toRpcGroup,
  toToolkit,
} from "@endless-testing/capability";
import { Effect } from "effect";

import {
  EndlessCapabilityError,
  EndlessWorkspace,
  diagnoseSnippet,
  endlessCapabilities,
  endlessContracts,
  getWeeklyReceipt,
  listSites,
  listTests,
  makeInMemoryEndlessWorkspace,
  previewUrlAudit,
  promoteWinner,
  registerSite,
  toggleKillSwitch,
  updateBrandBrief,
} from "../src/index.js";

const capabilityNames = [
  "registerSite",
  "listSites",
  "diagnoseSnippet",
  "toggleKillSwitch",
  "listTests",
  "promoteWinner",
  "updateBrandBrief",
  "previewUrlAudit",
  "getWeeklyReceipt",
];

const routes = [
  ["/sites", "get"],
  ["/sites", "post"],
  ["/sites/diagnose", "post"],
  ["/sites/kill-switch", "post"],
  ["/tests", "get"],
  ["/tests/promote", "post"],
  ["/brand/brief", "post"],
  ["/audit/preview", "post"],
  ["/receipts/latest", "get"],
] as const;

const cleanPage = `<html><body><h1>Ship calmer experiments</h1><a href="/start">Start free</a><blockquote>A real customer result</blockquote></body></html>`;

const snippetPage = (site: string): string =>
  `<html><head><script async src="https://api.endlesstesting.ai/api/sdk.js" data-site="${site}"></script></head></html>`;

const firstOf = <Item>(items: readonly Item[]): Item => {
  const [first] = items;

  if (first === undefined) {
    throw new Error("The seeded fixture is missing.");
  }

  return first;
};

const withWorkspace = <A, E>(effect: Effect.Effect<A, E, EndlessWorkspace>) =>
  Effect.provideService(
    effect,
    EndlessWorkspace,
    makeInMemoryEndlessWorkspace()
  );

describe("endless capability projections", () => {
  it("projects nine capabilities onto HTTP, RPC, MCP, and the CLI", () => {
    const document = toHttpApi("EndlessTesting", endlessCapabilities).openApi();

    for (const [path, method] of routes) {
      expect(document.paths[path]?.[method]).toBeDefined();
    }

    expect(document.paths["/sites"]).toMatchObject({
      get: expect.anything(),
      post: expect.anything(),
    });

    const rpc = toRpcGroup(endlessContracts);

    expect([...rpc.group.requests.keys()]).toStrictEqual(capabilityNames);

    const toolkit = toToolkit(endlessCapabilities);

    expect(Object.keys(toolkit.toolkit.tools)).toStrictEqual(capabilityNames);

    const commands = endlessCapabilities.map((capability) =>
      toCommand(capability)
    );

    expect(commands.map((command) => command.name)).toStrictEqual(
      capabilityNames
    );
  });
});

describe("registerSite and listSites", () => {
  it.effect("normalizes the host and returns a drop-in snippet", () =>
    withWorkspace(
      Effect.gen(function* registersSite() {
        const registration = yield* registerSite.handler({
          host: "https://Shop.Example/pricing",
          ownerId: "owner-a",
        });

        expect(registration.host).toBe("shop.example");
        expect(registration.killSwitchActive).toBe(false);
        expect(registration.snippetHtml).toBe(
          `<script async src="https://api.endlesstesting.ai/api/sdk.js" data-site="shop.example"></script>`
        );

        const failure = yield* registerSite
          .handler({ host: "https://", ownerId: "owner-a" })
          .pipe(Effect.flip);

        expect(failure).toBeInstanceOf(EndlessCapabilityError);
        expect(failure.code).toBe("invalid_input");
      })
    )
  );

  it.effect("never shows one owner the sites of another owner", () =>
    withWorkspace(
      Effect.gen(function* isolatesOwners() {
        yield* registerSite.handler({
          host: "shop.example",
          ownerId: "owner-a",
        });

        yield* registerSite.handler({
          host: "docs.example",
          ownerId: "owner-b",
        });

        const ownerA = yield* listSites.handler({ ownerId: "owner-a" });
        const ownerB = yield* listSites.handler({ ownerId: "owner-b" });

        expect(ownerA.sites.map((site) => site.host)).toStrictEqual([
          "shop.example",
        ]);
        expect(ownerB.sites.map((site) => site.host)).toStrictEqual([
          "docs.example",
        ]);

        const stranger = yield* listSites.handler({ ownerId: "owner-c" });

        expect(stranger.sites).toStrictEqual([]);
      })
    )
  );
});

describe("diagnoseSnippet", () => {
  it.effect("separates installed, wrong_site, and missing snippets", () =>
    withWorkspace(
      Effect.gen(function* diagnosesSnippets() {
        const installed = yield* diagnoseSnippet.handler({
          host: "shop.example",
          html: snippetPage("shop.example"),
        });

        expect(installed).toStrictEqual({
          host: "shop.example",
          installed: true,
          scriptSrcFound: "https://api.endlesstesting.ai/api/sdk.js",
          status: "installed",
        });

        const wrongSite = yield* diagnoseSnippet.handler({
          host: "shop.example",
          html: snippetPage("other.example"),
        });

        expect(wrongSite.status).toBe("wrong_site");
        expect(wrongSite.installed).toBe(false);

        const missing = yield* diagnoseSnippet.handler({
          host: "shop.example",
          html: "<html><body>Nothing here</body></html>",
        });

        expect(missing).toStrictEqual({
          host: "shop.example",
          installed: false,
          scriptSrcFound: null,
          status: "missing",
        });
      })
    )
  );
});

describe("updateBrandBrief", () => {
  it.effect("persists the guidelines for the domain", () =>
    withWorkspace(
      Effect.gen(function* updatesBrandBrief() {
        const brief = {
          allowedClaims: ["cuts reporting time"],
          brandName: "Endless",
          domainId: "domain-1",
          forbiddenClaims: ["guaranteed results"],
          forbiddenWords: ["cheap"],
          productDescription: "Automated A/B testing for small shops",
          toneOfVoice: "calm and concrete",
        };

        const result = yield* updateBrandBrief.handler(brief);

        expect(result).toStrictEqual({
          brandName: "Endless",
          domainId: "domain-1",
          updated: true,
        });

        const workspace = yield* EndlessWorkspace;
        const stored = yield* workspace.readBrandBrief("domain-1");

        expect(stored).toStrictEqual(brief);
      })
    )
  );
});

describe("previewUrlAudit", () => {
  it.effect("rejects a malformed URL with invalid_input", () =>
    withWorkspace(
      Effect.gen(function* rejectsMalformedUrl() {
        const failure = yield* previewUrlAudit
          .handler({ pageHtml: cleanPage, url: "not a url" })
          .pipe(Effect.flip);

        expect(failure).toBeInstanceOf(EndlessCapabilityError);
        expect(failure.code).toBe("invalid_input");
      })
    )
  );

  it.effect("returns three safety-checked previews for a clean page", () =>
    withWorkspace(
      Effect.gen(function* auditsCleanPage() {
        const audit = yield* previewUrlAudit.handler({
          pageHtml: cleanPage,
          url: "https://shop.example/pricing?utm=1#top",
        });

        expect(audit.canonicalUrl).toBe("https://shop.example/pricing");
        expect(audit.host).toBe("shop.example");
        expect(audit.leaks).toStrictEqual([]);
        expect(audit.previews).toHaveLength(3);

        for (const preview of audit.previews) {
          expect(preview.safetyPassed).toBe(true);
          expect(preview.safetyViolations).toStrictEqual([]);
        }

        const leaky = yield* previewUrlAudit.handler({
          pageHtml: "<html></html>",
          url: "https://shop.example",
        });

        expect(leaky.leaks.map((leak) => leak.code)).toStrictEqual([
          "missing-h1",
          "weak-cta",
          "missing-proof",
        ]);
        expect(leaky.previews.some((preview) => !preview.safetyPassed)).toBe(
          true
        );
      })
    )
  );
});

describe("promoteWinner", () => {
  it.effect("bakes the winner into a diff and an edge rule", () =>
    withWorkspace(
      Effect.gen(function* promotesWinner() {
        const registration = yield* registerSite.handler({
          host: "shop.example",
          ownerId: "owner-a",
        });

        const tests = yield* listTests.handler({
          domainId: registration.domainId,
        });

        const seeded = firstOf(tests.tests);

        const promotion = yield* promoteWinner.handler({
          domainId: registration.domainId,
          testId: seeded.id,
        });

        expect(promotion.status).toBe("promoted");
        expect(promotion.promotedTestId).toBe(seeded.id);
        expect(promotion.bakeDiff).toContain(`-${seeded.controlCopy}`);
        expect(promotion.bakeDiff).toContain(`+${seeded.variantCopy}`);

        expect(JSON.parse(promotion.edgeRule)).toMatchObject({
          enabled: true,
          expression: '(http.host eq "shop.example")',
          path: seeded.path,
        });

        const promoted = yield* listTests.handler({
          domainId: registration.domainId,
        });

        expect(promoted.tests[0]?.status).toBe("completed");

        const failure = yield* promoteWinner
          .handler({
            domainId: registration.domainId,
            testId: "test-missing",
          })
          .pipe(Effect.flip);

        expect(failure.code).toBe("not_found");
      })
    )
  );
});

describe("getWeeklyReceipt", () => {
  it.effect("summarizes the domain's promoted winner", () =>
    withWorkspace(
      Effect.gen(function* summarizesReceipt() {
        const registration = yield* registerSite.handler({
          host: "shop.example",
          ownerId: "owner-a",
        });

        const tests = yield* listTests.handler({
          domainId: registration.domainId,
        });

        const seeded = firstOf(tests.tests);

        yield* promoteWinner.handler({
          domainId: registration.domainId,
          testId: seeded.id,
        });

        const receipt = yield* getWeeklyReceipt.handler({
          domainId: registration.domainId,
        });

        expect(receipt.domainId).toBe(registration.domainId);
        expect(receipt.testsRunCount).toBe(1);
        expect(receipt.losersKilledCount).toBe(0);
        expect(receipt.winnerName).toBe(seeded.name);
        expect(receipt.winnerConfidencePct).toBe(seeded.confidencePct);
        expect(receipt.estMonthlyLiftUsd).toBe(8);
        expect(receipt.proofHash).toMatch(/^0x[0-9a-f]{8}$/u);
        expect(receipt.bakeDiff).toContain(seeded.variantCopy);
      })
    )
  );
});

describe("toggleKillSwitch", () => {
  it.effect("stops one domain's tests and leaves other domains running", () =>
    withWorkspace(
      Effect.gen(function* togglesKillSwitch() {
        const first = yield* registerSite.handler({
          host: "shop.example",
          ownerId: "owner-a",
        });

        const second = yield* registerSite.handler({
          host: "docs.example",
          ownerId: "owner-a",
        });

        const toggled = yield* toggleKillSwitch.handler({
          active: true,
          actor: "owner-a",
          domainId: first.domainId,
          reason: "Checkout incident",
        });

        expect(toggled).toStrictEqual({
          domainId: first.domainId,
          killSwitchActive: true,
          stoppedTestsCount: 1,
        });

        const firstTests = yield* listTests.handler({
          domainId: first.domainId,
        });

        const secondTests = yield* listTests.handler({
          domainId: second.domainId,
        });

        expect(firstTests.tests.map((test) => test.status)).toStrictEqual([
          "stopped",
        ]);
        expect(secondTests.tests.map((test) => test.status)).toStrictEqual([
          "running",
        ]);

        const sites = yield* listSites.handler({ ownerId: "owner-a" });
        const firstSite = sites.sites.find(
          (site) => site.domainId === first.domainId
        );

        expect(firstSite?.killSwitchActive).toBe(true);

        const receipt = yield* getWeeklyReceipt.handler({
          domainId: first.domainId,
        });

        expect(receipt.losersKilledCount).toBe(1);
        expect(receipt.winnerName).toBe("No winner yet");

        const resumed = yield* toggleKillSwitch.handler({
          active: false,
          actor: "owner-a",
          domainId: first.domainId,
        });

        expect(resumed).toStrictEqual({
          domainId: first.domainId,
          killSwitchActive: false,
          stoppedTestsCount: 0,
        });

        const failure = yield* toggleKillSwitch
          .handler({
            active: true,
            actor: "owner-a",
            domainId: "domain-missing",
          })
          .pipe(Effect.flip);

        expect(failure.code).toBe("not_found");
      })
    )
  );
});
