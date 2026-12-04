export {
  AllocationSourceSchema,
  BOT_UA_FRAGMENTS,
  EventIngestSchema,
  MAX_EVENT_BODY_BYTES,
  allocateFromSnapshot,
  isBotUserAgent,
  normalizePageUrl,
  parseKnownAllocations,
  randBeta,
  randGamma,
  seededRng,
  thompsonRank,
  validateEventIngest,
} from "./allocations.js";

export type {
  AllocationCandidateSnapshot,
  AllocationCandidateTest,
  AllocationCandidateVariant,
  AllocationRow,
  AllocationSource,
  EventIngest,
  EventIngestResult,
  ThompsonArmInput,
  ThompsonScore,
} from "./allocations.js";

export {
  AiProvider,
  type AiGenerationRequest,
  type AiGenerationResponse,
  type AiProviderService,
} from "./ai-provider.js";

export {
  CircuitBreakerInputSchema,
  DEFAULT_DECIDE_CONFIG,
  DecideArmSchema,
  decideBayesianTest,
  evaluateCircuitBreaker,
  validateCandidateVariant,
} from "./autonomous-engine.js";

export type {
  BayesianDecision,
  CandidateVariantDraft,
  CircuitBreakerDecision,
  CircuitBreakerInput,
  DecideArm,
  DecideConfig,
} from "./autonomous-engine.js";

export {
  EvaluatorInputSchema,
  autonomousEvaluatorMachine,
  evaluatorOutcome,
  runAutonomousEvaluator,
  type EvaluatorInput,
  type EvaluatorOutcome,
} from "./evaluator-machine.js";

export {
  GeneratorInputSchema,
  generatorOutcome,
  runVariantGenerator,
  variantGeneratorMachine,
  type GeneratorInput,
  type GeneratorOutcome,
} from "./generator-machine.js";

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

export {
  diagnoseSnippet,
  endlessCapabilities,
  endlessContracts,
  getWeeklyReceipt,
  listSites,
  listTests,
  previewUrlAudit,
  promoteWinner,
  registerSite,
  toggleKillSwitch,
  updateBrandBrief,
} from "./endless-capabilities.js";

export {
  AuditLeakSchema,
  AuditPreviewSchema,
  SiteRegistrationOutputSchema,
  SiteSummarySchema,
  TestSummarySchema,
  WeeklyReceiptOutputSchema,
  diagnoseSnippetContract,
  getWeeklyReceiptContract,
  listSitesContract,
  listTestsContract,
  previewUrlAuditContract,
  promoteWinnerContract,
  registerSiteContract,
  toggleKillSwitchContract,
  updateBrandBriefContract,
} from "./endless-contracts.js";

export type {
  AuditLeak,
  AuditPreview,
  SiteRegistrationOutput,
  SiteSummary,
  TestSummary,
  WeeklyReceiptOutput,
} from "./endless-contracts.js";

export { EndlessCapabilityError } from "./endless-errors.js";

export {
  EndlessWorkspace,
  makeInMemoryEndlessWorkspace,
} from "./endless-workspace.js";

export type { EndlessWorkspaceService } from "./endless-workspace.js";
