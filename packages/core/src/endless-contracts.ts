import { defineContract } from "@endless-testing/capability/contract";
import { Schema } from "effect";

import { TestStatusSchema } from "./domain.js";
import { EndlessCapabilityError } from "./endless-errors.js";

export const SiteSummarySchema = Schema.Struct({
  domainId: Schema.NonEmptyString,
  host: Schema.NonEmptyString,
  killSwitchActive: Schema.Boolean,
  name: Schema.NullOr(Schema.String),
  ownerId: Schema.NonEmptyString,
});

export type SiteSummary = typeof SiteSummarySchema.Type;

export const SiteRegistrationOutputSchema = Schema.Struct({
  domainId: Schema.NonEmptyString,
  host: Schema.NonEmptyString,
  killSwitchActive: Schema.Boolean,
  name: Schema.NullOr(Schema.String),
  ownerId: Schema.NonEmptyString,
  snippetHtml: Schema.NonEmptyString,
});

export type SiteRegistrationOutput = typeof SiteRegistrationOutputSchema.Type;

export const TestSummarySchema = Schema.Struct({
  confidencePct: Schema.Int,
  controlCopy: Schema.String,
  id: Schema.NonEmptyString,
  liftPct: Schema.Finite,
  name: Schema.NonEmptyString,
  path: Schema.NonEmptyString,
  status: TestStatusSchema,
  variantCopy: Schema.String,
  visitors: Schema.Int,
});

export type TestSummary = typeof TestSummarySchema.Type;

export const AuditLeakSchema = Schema.Struct({
  code: Schema.NonEmptyString,
  detail: Schema.NonEmptyString,
  severity: Schema.Literals(["low", "medium", "high"]),
});

export type AuditLeak = typeof AuditLeakSchema.Type;

export const AuditPreviewSchema = Schema.Struct({
  headline: Schema.NonEmptyString,
  safetyPassed: Schema.Boolean,
  safetyViolations: Schema.Array(Schema.NonEmptyString),
  summary: Schema.NonEmptyString,
  variantId: Schema.NonEmptyString,
});

export type AuditPreview = typeof AuditPreviewSchema.Type;

export const WeeklyReceiptOutputSchema = Schema.Struct({
  bakeDiff: Schema.NonEmptyString,
  domainId: Schema.NonEmptyString,
  estMonthlyLiftUsd: Schema.Finite,
  losersKilledCount: Schema.Int,
  proofHash: Schema.NonEmptyString,
  testsRunCount: Schema.Int,
  winnerConfidencePct: Schema.Finite,
  winnerName: Schema.NonEmptyString,
});

export type WeeklyReceiptOutput = typeof WeeklyReceiptOutputSchema.Type;

export const registerSiteContract = defineContract("registerSite", {
  description: "Register a customer site and return its drop-in snippet",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/sites" },
  input: Schema.Struct({
    host: Schema.NonEmptyString,
    name: Schema.optionalKey(Schema.String),
    ownerId: Schema.NonEmptyString,
  }),
  output: SiteRegistrationOutputSchema,
});

export type RegisterSiteInput = typeof registerSiteContract.input.Type;

export const listSitesContract = defineContract("listSites", {
  annotations: { idempotent: true, readOnly: true },
  description: "List the sites one owner has registered",
  failure: EndlessCapabilityError,
  http: { method: "GET", path: "/sites" },
  input: Schema.Struct({
    ownerId: Schema.NonEmptyString,
  }),
  output: Schema.Struct({ sites: Schema.Array(SiteSummarySchema) }),
});

export type ListSitesInput = typeof listSitesContract.input.Type;

export type ListSitesOutput = typeof listSitesContract.output.Type;

export const diagnoseSnippetContract = defineContract("diagnoseSnippet", {
  annotations: { idempotent: true, readOnly: true },
  description: "Check whether a page HTML carries the Endless Testing snippet",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/sites/diagnose" },
  input: Schema.Struct({
    host: Schema.NonEmptyString,
    html: Schema.String,
  }),
  output: Schema.Struct({
    host: Schema.NonEmptyString,
    installed: Schema.Boolean,
    scriptSrcFound: Schema.NullOr(Schema.String),
    status: Schema.Literals(["installed", "missing", "wrong_site"]),
  }),
});

export type DiagnoseSnippetInput = typeof diagnoseSnippetContract.input.Type;

export type DiagnoseSnippetOutput = typeof diagnoseSnippetContract.output.Type;

export const toggleKillSwitchContract = defineContract("toggleKillSwitch", {
  description: "Stop or resume every test on one domain",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/sites/kill-switch" },
  input: Schema.Struct({
    active: Schema.Boolean,
    actor: Schema.NonEmptyString,
    domainId: Schema.NonEmptyString,
    reason: Schema.optionalKey(Schema.String),
  }),
  output: Schema.Struct({
    domainId: Schema.NonEmptyString,
    killSwitchActive: Schema.Boolean,
    stoppedTestsCount: Schema.Int,
  }),
});

export type ToggleKillSwitchInput = typeof toggleKillSwitchContract.input.Type;

export type ToggleKillSwitchOutput =
  typeof toggleKillSwitchContract.output.Type;

export const listTestsContract = defineContract("listTests", {
  annotations: { idempotent: true, readOnly: true },
  description: "List the tests one domain has run",
  failure: EndlessCapabilityError,
  http: { method: "GET", path: "/tests" },
  input: Schema.Struct({
    domainId: Schema.NonEmptyString,
  }),
  output: Schema.Struct({ tests: Schema.Array(TestSummarySchema) }),
});

export type ListTestsInput = typeof listTestsContract.input.Type;

export type ListTestsOutput = typeof listTestsContract.output.Type;

export const promoteWinnerContract = defineContract("promoteWinner", {
  description: "Bake a finished test into the site as the promoted winner",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/tests/promote" },
  input: Schema.Struct({
    domainId: Schema.NonEmptyString,
    testId: Schema.NonEmptyString,
  }),
  output: Schema.Struct({
    bakeDiff: Schema.NonEmptyString,
    edgeRule: Schema.NonEmptyString,
    promotedTestId: Schema.NonEmptyString,
    status: Schema.Literals(["promoted"]),
  }),
});

export type PromoteWinnerInput = typeof promoteWinnerContract.input.Type;

export type PromoteWinnerOutput = typeof promoteWinnerContract.output.Type;

export const updateBrandBriefContract = defineContract("updateBrandBrief", {
  description: "Store the brand brief that grounds every generated claim",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/brand/brief" },
  input: Schema.Struct({
    allowedClaims: Schema.Array(Schema.String),
    brandName: Schema.NonEmptyString,
    domainId: Schema.NonEmptyString,
    forbiddenClaims: Schema.Array(Schema.String),
    forbiddenWords: Schema.Array(Schema.String),
    productDescription: Schema.NonEmptyString,
    toneOfVoice: Schema.NonEmptyString,
  }),
  output: Schema.Struct({
    brandName: Schema.NonEmptyString,
    domainId: Schema.NonEmptyString,
    updated: Schema.Boolean,
  }),
});

export type UpdateBrandBriefInput = typeof updateBrandBriefContract.input.Type;

export type UpdateBrandBriefOutput =
  typeof updateBrandBriefContract.output.Type;

export const previewUrlAuditContract = defineContract("previewUrlAudit", {
  annotations: { idempotent: true, readOnly: true },
  description: "Audit one page for leaks and preview safety-checked rewrites",
  failure: EndlessCapabilityError,
  http: { method: "POST", path: "/audit/preview" },
  input: Schema.Struct({
    pageHtml: Schema.String,
    url: Schema.NonEmptyString,
  }),
  output: Schema.Struct({
    canonicalUrl: Schema.NonEmptyString,
    host: Schema.NonEmptyString,
    leaks: Schema.Array(AuditLeakSchema),
    previews: Schema.Array(AuditPreviewSchema),
  }),
});

export type PreviewUrlAuditInput = typeof previewUrlAuditContract.input.Type;

export type PreviewUrlAuditOutput = typeof previewUrlAuditContract.output.Type;

export const getWeeklyReceiptContract = defineContract("getWeeklyReceipt", {
  annotations: { idempotent: true, readOnly: true },
  description: "Summarize the latest week of testing for one domain",
  failure: EndlessCapabilityError,
  http: { method: "GET", path: "/receipts/latest" },
  input: Schema.Struct({
    domainId: Schema.NonEmptyString,
  }),
  output: WeeklyReceiptOutputSchema,
});

export type GetWeeklyReceiptInput = typeof getWeeklyReceiptContract.input.Type;
