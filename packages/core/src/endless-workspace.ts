import { Context, Effect } from "effect";

import { normalizePageUrl } from "./allocations.js";
import { evaluateSafetyConstitution, normalizeHost } from "./domain.js";
import type {
  ClaimSafetyFlag,
  SafetyConstitutionResult,
  TestStatus,
} from "./domain.js";
import type {
  AuditLeak,
  AuditPreview,
  DiagnoseSnippetInput,
  DiagnoseSnippetOutput,
  GetWeeklyReceiptInput,
  ListSitesInput,
  ListSitesOutput,
  ListTestsInput,
  ListTestsOutput,
  PreviewUrlAuditInput,
  PreviewUrlAuditOutput,
  PromoteWinnerInput,
  PromoteWinnerOutput,
  RegisterSiteInput,
  SiteRegistrationOutput,
  SiteSummary,
  TestSummary,
  ToggleKillSwitchInput,
  ToggleKillSwitchOutput,
  UpdateBrandBriefInput,
  UpdateBrandBriefOutput,
  WeeklyReceiptOutput,
} from "./endless-contracts.js";
import { EndlessCapabilityError } from "./endless-errors.js";

interface PreviewBlueprint {
  readonly headline: string;
  readonly summary: string;
  readonly variantId: string;
}

interface WorkspaceSite {
  readonly domainId: string;
  readonly host: string;
  killSwitchActive: boolean;
  readonly name: string | null;
  readonly ownerId: string;
}

interface WorkspaceTest {
  readonly confidencePct: number;
  readonly controlCopy: string;
  readonly domainId: string;
  readonly id: string;
  readonly liftPct: number;
  readonly name: string;
  readonly path: string;
  status: TestStatus;
  readonly variantCopy: string;
  readonly visitors: number;
}

const CALL_TO_ACTION_PATTERN = /<a\b[^>]*\bhref=|href\s*=/u;

const PROOF_PATTERN = /<blockquote\b|testimonial|customer-stor|reviews?\b/iu;

const SCRIPT_SOURCE_PATTERN = /src\s*=\s*["'](?<source>[^"']*)["']/u;

const SCRIPT_TAG_PATTERN = /<script\b[^>]*>/gu;

const SITE_ATTRIBUTE_PATTERN = /data-site\s*=\s*["'](?<site>[^"']*)["']/u;

const SDK_SOURCE_FRAGMENTS: readonly string[] = [
  "api.endlesstesting.ai/api/sdk.js",
  "sdk-headless.js",
];

const PREVIEW_BLUEPRINTS: readonly PreviewBlueprint[] = [
  {
    headline: "State the outcome the visitor gets",
    summary: "Lead with the result, not the feature list.",
    variantId: "preview-headline",
  },
  {
    headline: "Put one real customer result above the fold",
    summary: "Quote a named customer with a concrete number.",
    variantId: "preview-proof",
  },
  {
    headline: "Give the page one primary action",
    summary: "Replace competing buttons with a single next step.",
    variantId: "preview-cta",
  },
];

const bakeDiffFor = (test: WorkspaceTest): string =>
  [
    `--- a${test.path}`,
    `+++ b${test.path}`,
    "@@ -1 +1 @@",
    `-${test.controlCopy}`,
    `+${test.variantCopy}`,
  ].join("\n");

const claimFlagsFor = (
  leaks: readonly AuditLeak[],
  variantId: string
): readonly ClaimSafetyFlag[] =>
  leaks.map((leak) => ({
    reason: `${variantId} keeps ${leak.code} visible to reviewers`,
    severity: "warning",
    text: leak.detail,
    type: "claim",
  }));

const edgeRuleFor = (site: WorkspaceSite, test: WorkspaceTest): string =>
  JSON.stringify(
    {
      action: "rewrite",
      description: `Serve the promoted winner for ${test.name}`,
      enabled: true,
      expression: `(http.host eq "${site.host}")`,
      id: `bake-${test.id}`,
      path: test.path,
      selector: "html",
    },
    null,
    2
  );

const isSdkSource = (source: string): boolean =>
  SDK_SOURCE_FRAGMENTS.some((fragment) => source.includes(fragment));

const leaksFor = (pageHtml: string): readonly AuditLeak[] => {
  const leaks: AuditLeak[] = [];

  if (!pageHtml.includes("<h1")) {
    leaks.push({
      code: "missing-h1",
      detail:
        "The page has no level-one heading, so the offer is invisible to search engines and screen readers.",
      severity: "high",
    });
  }

  if (!CALL_TO_ACTION_PATTERN.test(pageHtml)) {
    leaks.push({
      code: "weak-cta",
      detail: "No link or button gives the visitor a next step.",
      severity: "medium",
    });
  }

  if (!PROOF_PATTERN.test(pageHtml)) {
    leaks.push({
      code: "missing-proof",
      detail: "Nothing on the page shows a real customer result.",
      severity: "medium",
    });
  }

  return leaks;
};

const proofHashFor = (
  domainId: string,
  winner: WorkspaceTest | null
): string => {
  const seed = [
    domainId,
    winner?.id ?? "none",
    winner?.confidencePct ?? 0,
  ].join(":");

  let hash = 2_166_136_261;

  for (const char of seed) {
    hash = (hash * 131 + (char.codePointAt(0) ?? 0) + 1) % 2_147_483_647;
  }

  return `0x${hash.toString(16).padStart(8, "0")}`;
};

const safetyFor = (
  leaks: readonly AuditLeak[],
  variantId: string
): SafetyConstitutionResult =>
  evaluateSafetyConstitution({
    claimSafetyFlags: claimFlagsFor(leaks, variantId),
    claimsGrounded: leaks.length === 0,
    clsDeltaMs: 0,
    consoleErrorCount: 0,
    mobileOverflowPx: 0,
  });

const snippetFor = (host: string): string =>
  `<script async src="https://api.endlesstesting.ai/api/sdk.js" data-site="${host}"></script>`;

const diagnoseSnippet = (
  input: DiagnoseSnippetInput
): Effect.Effect<DiagnoseSnippetOutput, EndlessCapabilityError> =>
  Effect.sync(() => {
    const host = normalizeHost(input.host);

    let scriptSource: string | null = null;
    let snippetHost: string | null = null;

    for (const tag of input.html.matchAll(SCRIPT_TAG_PATTERN)) {
      const source = SCRIPT_SOURCE_PATTERN.exec(tag[0])?.groups?.source;

      if (source === undefined || !isSdkSource(source)) {
        continue;
      }

      scriptSource = source;
      snippetHost = SITE_ATTRIBUTE_PATTERN.exec(tag[0])?.groups?.site ?? null;

      break;
    }

    let status: DiagnoseSnippetOutput["status"] = "missing";

    if (scriptSource !== null) {
      const matched =
        snippetHost !== null && normalizeHost(snippetHost) === host;

      status = matched ? "installed" : "wrong_site";
    }

    return {
      host,
      installed: status === "installed",
      scriptSrcFound: scriptSource,
      status,
    };
  });

const previewUrlAudit = (
  input: PreviewUrlAuditInput
): Effect.Effect<PreviewUrlAuditOutput, EndlessCapabilityError> =>
  Effect.gen(function* previewUrlAuditOperation() {
    const canonicalUrl = normalizePageUrl(input.url);

    if (canonicalUrl === null) {
      return yield* new EndlessCapabilityError({
        code: "invalid_input",
        message: `"${input.url}" is not an http(s) page URL. Fix: call \`previewUrlAudit\` with a full URL such as \`https://shop.example/pricing\`.`,
      });
    }

    const leaks = leaksFor(input.pageHtml);
    const previews: AuditPreview[] = [];

    for (const blueprint of PREVIEW_BLUEPRINTS) {
      const safety = safetyFor(leaks, blueprint.variantId);

      previews.push({
        headline: blueprint.headline,
        safetyPassed: safety.passed,
        safetyViolations: safety.violations,
        summary: blueprint.summary,
        variantId: blueprint.variantId,
      });
    }

    return {
      canonicalUrl,
      host: normalizeHost(canonicalUrl),
      leaks,
      previews,
    };
  });

export interface EndlessWorkspaceService {
  readonly diagnoseSnippet: (
    input: DiagnoseSnippetInput
  ) => Effect.Effect<DiagnoseSnippetOutput, EndlessCapabilityError>;
  readonly getWeeklyReceipt: (
    input: GetWeeklyReceiptInput
  ) => Effect.Effect<WeeklyReceiptOutput, EndlessCapabilityError>;
  readonly listSites: (
    input: ListSitesInput
  ) => Effect.Effect<ListSitesOutput, EndlessCapabilityError>;
  readonly listTests: (
    input: ListTestsInput
  ) => Effect.Effect<ListTestsOutput, EndlessCapabilityError>;
  readonly previewUrlAudit: (
    input: PreviewUrlAuditInput
  ) => Effect.Effect<PreviewUrlAuditOutput, EndlessCapabilityError>;
  readonly promoteWinner: (
    input: PromoteWinnerInput
  ) => Effect.Effect<PromoteWinnerOutput, EndlessCapabilityError>;
  readonly readBrandBrief: (
    domainId: string
  ) => Effect.Effect<UpdateBrandBriefInput | null>;
  readonly registerSite: (
    input: RegisterSiteInput
  ) => Effect.Effect<SiteRegistrationOutput, EndlessCapabilityError>;
  readonly toggleKillSwitch: (
    input: ToggleKillSwitchInput
  ) => Effect.Effect<ToggleKillSwitchOutput, EndlessCapabilityError>;
  readonly updateBrandBrief: (
    input: UpdateBrandBriefInput
  ) => Effect.Effect<UpdateBrandBriefOutput, EndlessCapabilityError>;
}

export class EndlessWorkspace extends Context.Service<
  EndlessWorkspace,
  EndlessWorkspaceService
>()("@endless-testing/core/EndlessWorkspace") {}

export const makeInMemoryEndlessWorkspace = (): EndlessWorkspaceService => {
  const brandBriefs = new Map<string, UpdateBrandBriefInput>();
  const sites: WorkspaceSite[] = [];
  const tests: WorkspaceTest[] = [];

  let domainSeq = 0;
  let testSeq = 0;

  const seedTest = (site: WorkspaceSite) => {
    const seeded = tests.some((test) => test.domainId === site.domainId);

    if (seeded) {
      return;
    }

    testSeq += 1;

    tests.push({
      confidencePct: 62,
      controlCopy: "Start your free trial today",
      domainId: site.domainId,
      id: `test-${testSeq}`,
      liftPct: 3.5,
      name: "Calmer hero headline",
      path: "/",
      status: "running",
      variantCopy: "Start testing free for seven days",
      visitors: 240,
    });
  };

  const registerSite = (
    input: RegisterSiteInput
  ): Effect.Effect<SiteRegistrationOutput, EndlessCapabilityError> =>
    Effect.gen(function* registerSiteOperation() {
      const host = normalizeHost(input.host);

      if (host.length === 0) {
        return yield* new EndlessCapabilityError({
          code: "invalid_input",
          message: `A site needs a real host. Fix: call \`registerSite\` with a host such as \`shop.example\`.`,
        });
      }

      const existing = sites.find((candidate) => candidate.host === host);

      if (existing === undefined) {
        domainSeq += 1;

        const site: WorkspaceSite = {
          domainId: `domain-${domainSeq}`,
          host,
          killSwitchActive: false,
          name: input.name ?? null,
          ownerId: input.ownerId,
        };

        sites.push(site);
        seedTest(site);

        return {
          domainId: site.domainId,
          host: site.host,
          killSwitchActive: site.killSwitchActive,
          name: site.name,
          ownerId: site.ownerId,
          snippetHtml: snippetFor(site.host),
        };
      }

      if (existing.ownerId !== input.ownerId) {
        return yield* new EndlessCapabilityError({
          code: "forbidden",
          message: `Site ${host} belongs to another owner. Fix: register it from the account that already owns the domain.`,
        });
      }

      return {
        domainId: existing.domainId,
        host: existing.host,
        killSwitchActive: existing.killSwitchActive,
        name: existing.name,
        ownerId: existing.ownerId,
        snippetHtml: snippetFor(existing.host),
      };
    });

  const listSites = (
    input: ListSitesInput
  ): Effect.Effect<ListSitesOutput, EndlessCapabilityError> =>
    Effect.sync(() => {
      const summaries: SiteSummary[] = [];

      for (const site of sites) {
        if (site.ownerId !== input.ownerId) {
          continue;
        }

        summaries.push({
          domainId: site.domainId,
          host: site.host,
          killSwitchActive: site.killSwitchActive,
          name: site.name,
          ownerId: site.ownerId,
        });
      }

      return { sites: summaries };
    });

  const toggleKillSwitch = (
    input: ToggleKillSwitchInput
  ): Effect.Effect<ToggleKillSwitchOutput, EndlessCapabilityError> =>
    Effect.gen(function* toggleKillSwitchOperation() {
      const site = sites.find(
        (candidate) => candidate.domainId === input.domainId
      );

      if (site === undefined) {
        return yield* new EndlessCapabilityError({
          code: "not_found",
          message: `No site ${input.domainId}. Fix: call \`listSites\` for the owner's domains and retry with a listed id.`,
        });
      }

      site.killSwitchActive = input.active;

      let stoppedTestsCount = 0;

      if (input.active) {
        for (const test of tests) {
          const stopped =
            test.domainId === site.domainId &&
            (test.status === "running" || test.status === "building");

          if (!stopped) {
            continue;
          }

          test.status = "stopped";
          stoppedTestsCount += 1;
        }
      }

      return {
        domainId: site.domainId,
        killSwitchActive: site.killSwitchActive,
        stoppedTestsCount,
      };
    });

  const listTests = (
    input: ListTestsInput
  ): Effect.Effect<ListTestsOutput, EndlessCapabilityError> =>
    Effect.sync(() => {
      const summaries: TestSummary[] = [];

      for (const test of tests) {
        if (test.domainId !== input.domainId) {
          continue;
        }

        summaries.push({
          confidencePct: test.confidencePct,
          controlCopy: test.controlCopy,
          id: test.id,
          liftPct: test.liftPct,
          name: test.name,
          path: test.path,
          status: test.status,
          variantCopy: test.variantCopy,
          visitors: test.visitors,
        });
      }

      return { tests: summaries };
    });

  const promoteWinner = (
    input: PromoteWinnerInput
  ): Effect.Effect<PromoteWinnerOutput, EndlessCapabilityError> =>
    Effect.gen(function* promoteWinnerOperation() {
      const site = sites.find(
        (candidate) => candidate.domainId === input.domainId
      );

      if (site === undefined) {
        return yield* new EndlessCapabilityError({
          code: "not_found",
          message: `No site ${input.domainId}. Fix: register the domain with \`registerSite\` before promoting a test.`,
        });
      }

      const test = tests.find(
        (candidate) =>
          candidate.id === input.testId && candidate.domainId === site.domainId
      );

      if (test === undefined) {
        return yield* new EndlessCapabilityError({
          code: "not_found",
          message: `No test ${input.testId} on ${site.host}. Fix: call \`listTests\` and promote a listed test id.`,
        });
      }

      test.status = "completed";

      const status: PromoteWinnerOutput["status"] = "promoted";

      return {
        bakeDiff: bakeDiffFor(test),
        edgeRule: edgeRuleFor(site, test),
        promotedTestId: test.id,
        status,
      };
    });

  const updateBrandBrief = (
    input: UpdateBrandBriefInput
  ): Effect.Effect<UpdateBrandBriefOutput, EndlessCapabilityError> =>
    Effect.sync(() => {
      brandBriefs.set(input.domainId, input);

      return {
        brandName: input.brandName,
        domainId: input.domainId,
        updated: true,
      };
    });

  const readBrandBrief = (
    domainId: string
  ): Effect.Effect<UpdateBrandBriefInput | null> =>
    Effect.sync(() => brandBriefs.get(domainId) ?? null);

  const getWeeklyReceipt = (
    input: GetWeeklyReceiptInput
  ): Effect.Effect<WeeklyReceiptOutput, EndlessCapabilityError> =>
    Effect.gen(function* getWeeklyReceiptOperation() {
      const site = sites.find(
        (candidate) => candidate.domainId === input.domainId
      );

      if (site === undefined) {
        return yield* new EndlessCapabilityError({
          code: "not_found",
          message: `No site ${input.domainId}. Fix: call \`listSites\` for the owner's domains and read a listed receipt.`,
        });
      }

      const domainTests = tests.filter(
        (test) => test.domainId === site.domainId
      );

      let losersKilledCount = 0;
      let winner: WorkspaceTest | null = null;

      for (const test of domainTests) {
        if (test.status === "stopped") {
          losersKilledCount += 1;
        }

        const better =
          winner === null || test.confidencePct > winner.confidencePct;

        if (test.status === "completed" && better) {
          winner = test;
        }
      }

      const winnerName = winner === null ? "No winner yet" : winner.name;

      const winnerConfidencePct = winner === null ? 0 : winner.confidencePct;

      const estMonthlyLiftUsd =
        winner === null
          ? 0
          : Math.round(winner.visitors * (winner.liftPct / 100));

      const bakeDiff =
        winner === null
          ? "No bake diff yet: promote a winner to bake the change."
          : bakeDiffFor(winner);

      return {
        bakeDiff,
        domainId: site.domainId,
        estMonthlyLiftUsd,
        losersKilledCount,
        proofHash: proofHashFor(site.domainId, winner),
        testsRunCount: domainTests.length,
        winnerConfidencePct,
        winnerName,
      };
    });

  return {
    diagnoseSnippet,
    getWeeklyReceipt,
    listSites,
    listTests,
    previewUrlAudit,
    promoteWinner,
    readBrandBrief,
    registerSite,
    toggleKillSwitch,
    updateBrandBrief,
  };
};
