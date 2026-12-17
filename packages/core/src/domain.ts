import { Schema } from "effect";

export const DomainIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("DomainId")
);

export type DomainId = typeof DomainIdSchema.Type;

export const TestRunIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("TestRunId")
);

export type TestRunId = typeof TestRunIdSchema.Type;

export const TestIdSchema = Schema.NonEmptyString.pipe(Schema.brand("TestId"));

export type TestId = typeof TestIdSchema.Type;

export const VariantIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("VariantId")
);

export type VariantId = typeof VariantIdSchema.Type;

export const UserIdSchema = Schema.NonEmptyString.pipe(Schema.brand("UserId"));

export type UserId = typeof UserIdSchema.Type;

export const BrandDocIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("BrandDocId")
);

export type BrandDocId = typeof BrandDocIdSchema.Type;

export const UrlAuditIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("UrlAuditId")
);

export type UrlAuditId = typeof UrlAuditIdSchema.Type;

export const WeeklyReceiptIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("WeeklyReceiptId")
);

export type WeeklyReceiptId = typeof WeeklyReceiptIdSchema.Type;

export const TestRunStatusSchema = Schema.Literals([
  "draft",
  "running",
  "paused",
  "completed",
  "error",
]);

export type TestRunStatus = typeof TestRunStatusSchema.Type;

export const TestStatusSchema = Schema.Literals([
  "draft",
  "building",
  "running",
  "paused",
  "archiving",
  "completed",
  "error",
  "stopped",
]);

export type TestStatus = typeof TestStatusSchema.Type;

export const VariantStatusSchema = Schema.Literals([
  "draft",
  "running",
  "disabled",
  "error",
]);

export type VariantStatus = typeof VariantStatusSchema.Type;

export const AnalyticsEventTypeSchema = Schema.Literals([
  "impression",
  "click",
  "conversion",
  "bounce",
  "js_error",
  "cls_spike",
]);

export type AnalyticsEventType = typeof AnalyticsEventTypeSchema.Type;

export const SubscriptionStatusSchema = Schema.Literals([
  "active",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "past_due",
  "paused",
  "trialing",
  "unpaid",
]);

export type SubscriptionStatus = typeof SubscriptionStatusSchema.Type;

export const EntitlementReasonSchema = Schema.Literals([
  "active_subscription",
  "trialing",
  "comped",
  "admin",
  "unpaid",
]);

export type EntitlementReason = typeof EntitlementReasonSchema.Type;

export const ClaimSafetyFlagSchema = Schema.Struct({
  reason: Schema.NonEmptyString,
  severity: Schema.Literals(["info", "warning", "blocking"]),
  text: Schema.NonEmptyString,
  type: Schema.NonEmptyString,
});

export type ClaimSafetyFlag = typeof ClaimSafetyFlagSchema.Type;

export const SafetyConstitutionInputSchema = Schema.Struct({
  claimSafetyFlags: Schema.Array(ClaimSafetyFlagSchema),
  claimsGrounded: Schema.Boolean,
  clsDeltaMs: Schema.Number,
  consoleErrorCount: Schema.Int,
  mobileOverflowPx: Schema.Int,
});

export type SafetyConstitutionInput = typeof SafetyConstitutionInputSchema.Type;

export const SafetyConstitutionResultSchema = Schema.Struct({
  passed: Schema.Boolean,
  violations: Schema.Array(Schema.NonEmptyString),
});

export type SafetyConstitutionResult =
  typeof SafetyConstitutionResultSchema.Type;

export const VariantChangeSchema = Schema.Struct({
  applyTiming: Schema.Literals([
    "immediate",
    "dom_ready",
    "on_mutation",
    "on_event",
  ]),
  changeType: Schema.Literals([
    "text",
    "html",
    "attr",
    "css",
    "js",
    "insert",
    "remove",
    "class",
  ]),
  cssText: Schema.optionalKey(Schema.String),
  enabled: Schema.Boolean,
  innerHtml: Schema.optionalKey(Schema.String),
  insertHtml: Schema.optionalKey(Schema.String),
  insertWhere: Schema.optionalKey(
    Schema.Literals(["before", "after", "prepend", "append"])
  ),
  jsCode: Schema.optionalKey(Schema.String),
  once: Schema.Boolean,
  selector: Schema.NonEmptyString,
  selectorType: Schema.Literals(["css", "xpath"]),
  sortOrder: Schema.Int,
});

export type VariantChange = typeof VariantChangeSchema.Type;

export const SiteDomainSchema = Schema.Struct({
  apiKeyPrefix: Schema.NullOr(Schema.String),
  host: Schema.NonEmptyString,
  id: DomainIdSchema,
  killSwitchActive: Schema.Boolean,
  name: Schema.NullOr(Schema.String),
  nextRunSeq: Schema.Int,
  ownerId: Schema.NullOr(UserIdSchema),
});

export type SiteDomain = typeof SiteDomainSchema.Type;

export const EntitlementInputSchema = Schema.Struct({
  adminAllowlist: Schema.Array(Schema.String),
  compedPatterns: Schema.Array(Schema.String),
  email: Schema.String,
  subscriptionStatus: Schema.NullOr(SubscriptionStatusSchema),
});

export type EntitlementInput = typeof EntitlementInputSchema.Type;

export const EntitlementDecisionSchema = Schema.Struct({
  allowed: Schema.Boolean,
  reason: EntitlementReasonSchema,
});

export type EntitlementDecision = typeof EntitlementDecisionSchema.Type;

export const RateLimitDecisionSchema = Schema.Struct({
  allowed: Schema.Boolean,
  remaining: Schema.Int,
  resetAtMs: Schema.Int,
});

export type RateLimitDecision = typeof RateLimitDecisionSchema.Type;

const normalizeHostOnce = (raw: string): string => {
  const withoutProtocol = raw
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/)+/u, "");

  const [authority = ""] = withoutProtocol.split(/[/?#]/u);

  return authority.replace(/(?::\d*)+$/u, "").replace(/\.+$/u, "");
};

export const normalizeHost = (raw: string): string => {
  const next = normalizeHostOnce(raw);

  return next === raw ? raw : normalizeHost(next);
};

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

export const parseCsvList = (raw: string): readonly string[] =>
  raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);

const plusWildcard = "+*@";

export const matchesEmailPattern = (
  email: string,
  pattern: string
): boolean => {
  const normalizedEmail = normalizeEmail(email);
  const normalizedPattern = normalizeEmail(pattern);

  if (normalizedEmail.length === 0 || normalizedPattern.length === 0) {
    return false;
  }

  if (normalizedPattern.startsWith("@")) {
    return normalizedEmail.endsWith(normalizedPattern);
  }

  const wildcardAt = normalizedPattern.indexOf(plusWildcard);

  if (wildcardAt !== -1) {
    const prefix = normalizedPattern.slice(0, wildcardAt);
    const domain = normalizedPattern.slice(wildcardAt + plusWildcard.length);
    const separator = normalizedEmail.lastIndexOf("@");

    return (
      separator !== -1 &&
      normalizedEmail.slice(separator + 1) === domain &&
      normalizedEmail.slice(0, separator).startsWith(`${prefix}+`)
    );
  }

  return normalizedEmail === normalizedPattern;
};

export const isAdminEmail = (
  email: string,
  allowlist: readonly string[]
): boolean => {
  if (normalizeEmail(email).length === 0 || allowlist.length === 0) {
    return false;
  }

  return allowlist.some((pattern) => matchesEmailPattern(email, pattern));
};

export const evaluateEntitlement = (
  input: EntitlementInput
): EntitlementDecision => {
  if (isAdminEmail(input.email, input.adminAllowlist)) {
    return { allowed: true, reason: "admin" };
  }

  if (
    input.compedPatterns.some((pattern) =>
      matchesEmailPattern(input.email, pattern)
    )
  ) {
    return { allowed: true, reason: "comped" };
  }

  if (input.subscriptionStatus === "active") {
    return { allowed: true, reason: "active_subscription" };
  }

  if (input.subscriptionStatus === "trialing") {
    return { allowed: true, reason: "trialing" };
  }

  return { allowed: false, reason: "unpaid" };
};

export const evaluateSafetyConstitution = (
  input: SafetyConstitutionInput
): SafetyConstitutionResult => {
  const violations: string[] = [];

  if (!input.claimsGrounded) {
    violations.push("ungrounded-claim");
  }

  if (input.claimSafetyFlags.some((flag) => flag.severity === "blocking")) {
    violations.push("blocking-safety-flag");
  }

  if (input.mobileOverflowPx > 0) {
    violations.push("mobile-overflow");
  }

  if (input.consoleErrorCount > 0) {
    violations.push("console-error");
  }

  if (input.clsDeltaMs > 0) {
    violations.push("cls-regression");
  }

  return { passed: violations.length === 0, violations };
};

export const checkFixedWindowRateLimit = (
  currentCount: number,
  windowStartMs: number,
  nowMs: number,
  windowMs: number,
  limit: number
): RateLimitDecision => {
  if (nowMs - windowStartMs >= windowMs) {
    return {
      allowed: limit >= 1,
      remaining: Math.max(0, limit - 1),
      resetAtMs: nowMs + windowMs,
    };
  }

  const allowed = currentCount < limit;
  const nextCount = allowed ? currentCount + 1 : currentCount;

  return {
    allowed,
    remaining: Math.max(0, limit - nextCount),
    resetAtMs: windowStartMs + windowMs,
  };
};
