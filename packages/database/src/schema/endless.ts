import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const domains = sqliteTable("domains", {
  apiKeyHash: text("api_key_hash"),
  apiKeyPrefix: text("api_key_prefix"),
  createdAt: integer("created_at").notNull().default(0),
  host: text("host").notNull().unique(),
  id: text("id").primaryKey().notNull(),
  killSwitchActivatedAt: integer("kill_switch_activated_at"),
  killSwitchActivatedBy: text("kill_switch_activated_by"),
  killSwitchActive: integer("kill_switch_active", { mode: "boolean" })
    .notNull()
    .default(false),
  name: text("name"),
  nextRunSeq: integer("next_run_seq").notNull().default(1),
  ownerId: text("owner_id"),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const testRuns = sqliteTable(
  "test_runs",
  {
    createdAt: integer("created_at").notNull().default(0),
    domainId: text("domain_id").notNull(),
    humanId: text("human_id").notNull().unique(),
    id: text("id").primaryKey().notNull(),
    name: text("name").notNull(),
    nextTestSeq: integer("next_test_seq").notNull().default(1),
    runShortCode: text("run_short_code").notNull(),
    seq: integer("seq").notNull(),
    status: text("status").notNull().default("draft"),
    updatedAt: integer("updated_at").notNull().default(0),
    url: text("url").notNull(),
  },
  (table) => [index("test_runs_domain_idx").on(table.domainId)]
);

export const tests = sqliteTable(
  "tests",
  {
    createdAt: integer("created_at").notNull().default(0),
    emergencyStop: integer("emergency_stop", { mode: "boolean" })
      .notNull()
      .default(false),
    hypothesis: text("hypothesis"),
    id: text("id").primaryKey().notNull(),
    name: text("name").notNull(),
    nextVariantSeq: integer("next_variant_seq").notNull().default(1),
    runId: text("run_id").notNull(),
    seqWithinRun: integer("seq_within_run").notNull(),
    status: text("status").notNull().default("draft"),
    stoppedReason: text("stopped_reason"),
    trafficPercent: integer("traffic_percent").notNull().default(100),
    updatedAt: integer("updated_at").notNull().default(0),
  },
  (table) => [index("tests_run_idx").on(table.runId)]
);

export const variants = sqliteTable(
  "variants",
  {
    changes: text("changes").notNull().default("[]"),
    claimSafetyFlags: text("claim_safety_flags").notNull().default("[]"),
    conversions: integer("conversions").notNull().default(0),
    createdAt: integer("created_at").notNull().default(0),
    id: text("id").primaryKey().notNull(),
    impressions: integer("impressions").notNull().default(0),
    isControl: integer("is_control", { mode: "boolean" })
      .notNull()
      .default(false),
    key: text("key").notNull(),
    name: text("name").notNull(),
    requiresReview: integer("requires_review", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("draft"),
    testId: text("test_id").notNull(),
    updatedAt: integer("updated_at").notNull().default(0),
    weight: integer("weight").notNull().default(50),
  },
  (table) => [index("variants_test_idx").on(table.testId)]
);

export const analyticsEvents = sqliteTable("analytics_events", {
  createdAt: integer("created_at").notNull().default(0),
  eventType: text("event_type").notNull(),
  id: text("id").primaryKey().notNull(),
  pageUrl: text("page_url"),
  revenue: integer("revenue"),
  sessionId: text("session_id").notNull(),
  testId: text("test_id").notNull(),
  variantId: text("variant_id").notNull(),
  visitorId: text("visitor_id").notNull(),
});

export const brandContexts = sqliteTable("brand_contexts", {
  allowedClaims: text("allowed_claims").notNull().default("[]"),
  brandName: text("brand_name"),
  createdAt: integer("created_at").notNull().default(0),
  domainId: text("domain_id").notNull().unique(),
  forbiddenClaims: text("forbidden_claims").notNull().default("[]"),
  forbiddenWords: text("forbidden_words").notNull().default("[]"),
  id: text("id").primaryKey().notNull(),
  productDescription: text("product_description"),
  toneOfVoice: text("tone_of_voice"),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const brandDocs = sqliteTable("brand_docs", {
  contentText: text("content_text"),
  createdAt: integer("created_at").notNull().default(0),
  domainId: text("domain_id").notNull(),
  filename: text("filename").notNull(),
  id: text("id").primaryKey().notNull(),
  mimeType: text("mime_type").notNull(),
  parseStatus: text("parse_status").notNull().default("pending"),
  r2Key: text("r2_key").notNull().unique(),
  sizeBytes: integer("size_bytes").notNull().default(0),
});

export const accountApiTokens = sqliteTable("account_api_tokens", {
  createdAt: integer("created_at").notNull().default(0),
  id: text("id").primaryKey().notNull(),
  revokedAt: integer("revoked_at"),
  tokenHash: text("token_hash").notNull(),
  tokenPrefix: text("token_prefix").notNull().unique(),
  userId: text("user_id").notNull(),
});

export const requestRates = sqliteTable("request_rates", {
  count: integer("count").notNull().default(0),
  key: text("key").primaryKey().notNull(),
  windowStart: integer("window_start").notNull().default(0),
});

export const subscriptions = sqliteTable("subscription", {
  billingInterval: text("billing_interval"),
  createdAt: integer("created_at").notNull().default(0),
  id: text("id").primaryKey().notNull(),
  plan: text("plan").notNull(),
  referenceId: text("reference_id").notNull(),
  status: text("status").notNull().default("incomplete"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const urlAudits = sqliteTable("url_audits", {
  createdAt: integer("created_at").notNull().default(0),
  host: text("host").notNull(),
  id: text("id").primaryKey().notNull(),
  leaksJson: text("leaks_json").notNull().default("[]"),
  previewsJson: text("previews_json").notNull().default("[]"),
  requesterHash: text("requester_hash"),
  status: text("status").notNull().default("pending"),
  url: text("url").notNull(),
});

export const weeklyReceipts = sqliteTable("weekly_receipts", {
  bakeDiff: text("bake_diff"),
  createdAt: integer("created_at").notNull().default(0),
  domainId: text("domain_id").notNull(),
  estMonthlyLiftUsd: integer("est_monthly_lift_usd"),
  id: text("id").primaryKey().notNull(),
  losersKilledCount: integer("losers_killed_count").notNull().default(0),
  proofHash: text("proof_hash"),
  sentAt: integer("sent_at"),
  testsRunCount: integer("tests_run_count").notNull().default(0),
  weekStartMs: integer("week_start_ms").notNull(),
  winnerConfidence: integer("winner_confidence"),
  winnerTestId: text("winner_test_id"),
});
