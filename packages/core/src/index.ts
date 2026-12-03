export { AppConfig } from "./app-config.js";

export { ConfigService } from "./config-service.js";

export { FileInspector } from "./file-inspector.js";

export { inspectFileContract } from "./contracts.js";

export { capabilities, inspectFile } from "./inspect-file.js";

export {
  inspectMachine,
  runInspectMachine,
  type InspectOutcome,
} from "./inspect-machine.js";

export {
  FileStatsError,
  FileStatsSchema,
  formatFileStats,
  summarizeBytes,
  summarizeText,
  type FileStats,
} from "./stats.js";

export { PLAN, PlanSchema, annualSavingsUsd, describePlan } from "./plan.js";

export type { Plan } from "./plan.js";

export {
  AnalyticsEventTypeSchema,
  BrandDocIdSchema,
  ClaimSafetyFlagSchema,
  DomainIdSchema,
  EntitlementDecisionSchema,
  EntitlementInputSchema,
  EntitlementReasonSchema,
  RateLimitDecisionSchema,
  SafetyConstitutionInputSchema,
  SafetyConstitutionResultSchema,
  SiteDomainSchema,
  SubscriptionStatusSchema,
  TestIdSchema,
  TestRunIdSchema,
  TestRunStatusSchema,
  TestStatusSchema,
  UrlAuditIdSchema,
  UserIdSchema,
  VariantChangeSchema,
  VariantIdSchema,
  VariantStatusSchema,
  WeeklyReceiptIdSchema,
  checkFixedWindowRateLimit,
  evaluateEntitlement,
  evaluateSafetyConstitution,
  isAdminEmail,
  matchesEmailPattern,
  normalizeEmail,
  normalizeHost,
  parseCsvList,
} from "./domain.js";

export type {
  AnalyticsEventType,
  BrandDocId,
  ClaimSafetyFlag,
  DomainId,
  EntitlementDecision,
  EntitlementInput,
  EntitlementReason,
  RateLimitDecision,
  SafetyConstitutionInput,
  SafetyConstitutionResult,
  SiteDomain,
  SubscriptionStatus,
  TestId,
  TestRunId,
  TestRunStatus,
  TestStatus,
  UrlAuditId,
  UserId,
  VariantChange,
  VariantId,
  VariantStatus,
  WeeklyReceiptId,
} from "./domain.js";
