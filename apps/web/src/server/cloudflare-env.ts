import { normalizePageUrl } from "@endless-testing/core/allocations";
import type {
  AllocationCandidateSnapshot,
  AllocationCandidateTest,
  AllocationCandidateVariant,
  EventIngest,
} from "@endless-testing/core/allocations";
import { decideBayesianTest } from "@endless-testing/core/autonomous";
import { Data, DateTime, Effect, Match, Option, Random, Schema } from "effect";

import type {
  DailyConversionPointValue,
  DashboardPropsValue,
  DashboardStatusValue,
  ExperimentStatusValue,
  ExperimentSummaryValue,
} from "../client/dashboard/model.js";
import { dashboardProps } from "./dashboard-page.js";
import { defaultEdgeApiDeps } from "./edge-api.js";
import type { BakeDiffExport, EdgeApiDeps } from "./edge-api.js";

export interface CloudflareD1Result {
  readonly results?: readonly object[];
}

export interface CloudflareD1RunResult {
  readonly success?: boolean;
}

export interface CloudflareD1PreparedStatement {
  readonly all: () => Promise<CloudflareD1Result>;
  readonly bind: (
    ...values: readonly unknown[]
  ) => CloudflareD1PreparedStatement;
  readonly first: () => Promise<object | null>;
  readonly run: () => Promise<CloudflareD1RunResult>;
}

export interface CloudflareD1Database {
  readonly prepare: (query: string) => CloudflareD1PreparedStatement;
}

export interface CloudflareKvNamespace {
  readonly delete?: (key: string) => Promise<void>;
  readonly get: (key: string) => Promise<string | null>;
}

export interface CloudflareAnalyticsDataPoint {
  readonly blobs?: readonly string[];
  readonly doubles?: readonly number[];
  readonly indexes?: readonly string[];
}

export interface CloudflareAnalyticsEngine {
  readonly writeDataPoint: (data: CloudflareAnalyticsDataPoint) => void;
}

export interface CloudflareWorkerEnv {
  readonly AB_EVENTS_WAE?: CloudflareAnalyticsEngine;
  readonly ALLOCATION_CANDIDATES_KV?: CloudflareKvNamespace;
  readonly ADMIN_EMAILS?: string;
  readonly BETTER_AUTH_SECRET?: string;
  readonly DB?: CloudflareD1Database;
  readonly RESEND_API_KEY?: string;
  readonly STRIPE_PRICE_ANNUAL?: string;
  readonly STRIPE_PRICE_MONTHLY?: string;
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
}

export interface DashboardViewer {
  readonly isAdmin: boolean;
  readonly userId: string;
}

export interface LaunchExperimentInput {
  readonly originalCopy: string;
  readonly path?: string;
  readonly selector: string;
  readonly siteHost: string;
  readonly title: string;
  readonly variantCopy: string;
}

class CloudflareBindingError extends Data.TaggedError(
  "CloudflareBindingError"
)<{
  readonly operation: string;
}> {}

const FlagSchema = Schema.NullOr(Schema.Union([Schema.Finite, Schema.Boolean]));

const DomainRowSchema = Schema.Struct({
  host: Schema.String,
  id: Schema.String,
  kill_switch_active: FlagSchema,
  name: Schema.NullOr(Schema.String),
  owner_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const OwnerRowSchema = Schema.Struct({
  owner_id: Schema.NullOr(Schema.String),
});

const TestRunRowSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.String,
  url: Schema.String,
});

const TestRowSchema = Schema.Struct({
  id: Schema.String,
  meta: Schema.NullOr(Schema.String),
  name: Schema.String,
  status: Schema.String,
  url: Schema.optionalKey(Schema.String),
});

const VariantRowSchema = Schema.Struct({
  changes: Schema.NullOr(Schema.String),
  conversions: Schema.NullOr(Schema.Finite),
  css: Schema.optionalKey(Schema.NullOr(Schema.String)),
  id: Schema.String,
  impressions: Schema.NullOr(Schema.Finite),
  is_control: FlagSchema,
  js: Schema.optionalKey(Schema.NullOr(Schema.String)),
  key: Schema.String,
  name: Schema.String,
  requires_review: Schema.optionalKey(FlagSchema),
  status: Schema.NullOr(Schema.String),
});

const CountRowSchema = Schema.Struct({
  cnt: Schema.NullOr(Schema.Finite),
});

const DailyEventRowSchema = Schema.Struct({
  cnt: Schema.NullOr(Schema.Finite),
  day: Schema.NullOr(Schema.String),
  event_type: Schema.String,
  variant_id: Schema.NullOr(Schema.String),
});

const TelemetryCountRowSchema = Schema.Struct({
  cnt: Schema.NullOr(Schema.Finite),
  event_type: Schema.String,
});

type DomainRow = typeof DomainRowSchema.Type;

type TestRunRow = typeof TestRunRowSchema.Type;

type TestRow = typeof TestRowSchema.Type;

type VariantRow = typeof VariantRowSchema.Type;

type CountRow = typeof CountRowSchema.Type;

type DailyEventRow = typeof DailyEventRowSchema.Type;

type TelemetryCountRow = typeof TelemetryCountRowSchema.Type;

type OwnerRow = typeof OwnerRowSchema.Type;

const VariantChangeStrictSchema = Schema.Struct({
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

const LegacyChangeSchema = Schema.Struct({
  applyTiming: Schema.optionalKey(
    Schema.Literals(["immediate", "dom_ready", "on_mutation", "on_event"])
  ),
  changeType: Schema.optionalKey(
    Schema.Literals([
      "text",
      "html",
      "attr",
      "css",
      "js",
      "insert",
      "remove",
      "class",
      "attribute",
    ])
  ),
  css: Schema.optionalKey(Schema.String),
  cssText: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
  innerHtml: Schema.optionalKey(Schema.String),
  insertHtml: Schema.optionalKey(Schema.String),
  insertWhere: Schema.optionalKey(
    Schema.Literals(["before", "after", "prepend", "append"])
  ),
  js: Schema.optionalKey(Schema.String),
  jsCode: Schema.optionalKey(Schema.String),
  once: Schema.optionalKey(Schema.Boolean),
  selector: Schema.NonEmptyString,
  selectorType: Schema.optionalKey(Schema.Literals(["css", "xpath", "text"])),
  sortOrder: Schema.optionalKey(Schema.Int),
});

const LegacyChangesJson = Schema.fromJsonString(
  Schema.Array(LegacyChangeSchema)
);

type LegacyChange = typeof LegacyChangeSchema.Type;

type VariantChangeStrict = typeof VariantChangeStrictSchema.Type;

const TestMetaJson = Schema.fromJsonString(
  Schema.Struct({
    targetSelector: Schema.optionalKey(Schema.NullOr(Schema.String)),
  })
);

const CachedVariantSchema = Schema.Struct({
  changes: Schema.Array(VariantChangeStrictSchema),
  conversions: Schema.Finite,
  css: Schema.NullOr(Schema.String),
  id: Schema.NonEmptyString,
  impressions: Schema.Finite,
  isControl: Schema.Boolean,
  js: Schema.NullOr(Schema.String),
  key: Schema.NonEmptyString,
});

const CachedTestSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  mode: Schema.Literals(["running", "winner"]),
  selector: Schema.NullOr(Schema.String),
  variants: Schema.Array(CachedVariantSchema),
});

const CachedSnapshotJson = Schema.fromJsonString(
  Schema.Struct({
    domainId: Schema.NullOr(Schema.String),
    generatedAt: Schema.Finite,
    killSwitchActive: Schema.Boolean,
    runId: Schema.NullOr(Schema.String),
    schemaVersion: Schema.Literal(3),
    tests: Schema.Array(CachedTestSchema),
    url: Schema.NonEmptyString,
  })
);

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

const MAX_DAILY_TREND_POINTS = 14;

const MIN_LIFT_VISITORS = 20;

const MAX_RECENT_TESTS = 8;

const CIRCUIT_BREAKER_THRESHOLD = 5;

const DEFAULT_SNIPPET_HOST = "appbe.endlesstesting.ai";

const PREFERRED_SITE_HOST = "valentinyeo.com";

const DOMAINS_QUERY =
  "SELECT id, host, name, kill_switch_active, owner_id FROM domains";

const TEST_OWNER_QUERY =
  "SELECT d.owner_id FROM domains d JOIN test_runs r ON r.domain_id = d.id JOIN tests t ON t.run_id = r.id WHERE t.id = ? LIMIT 1";

const DAILY_TREND_QUERY =
  "SELECT strftime('%Y-%m-%d', created_at / 1000, 'unixepoch') AS day, variant_id, event_type, COUNT(*) AS cnt FROM analytics_events WHERE test_id = ? AND created_at >= ? AND event_type IN ('impression', 'conversion', 'click') GROUP BY day, variant_id, event_type ORDER BY day ASC";

const TELEMETRY_COUNTS_QUERY =
  "SELECT event_type, COUNT(*) AS cnt FROM analytics_events WHERE test_id = ? AND event_type IN ('js_error', 'cls_spike') GROUP BY event_type";

const INSERT_TEST_RUN_QUERY =
  "INSERT INTO test_runs (id, domain_id, url, name, status, run_short_code, seq, human_id, next_test_seq, created_at, updated_at) VALUES (?, ?, ?, ?, 'running', ?, 1, ?, 2, ?, ?)";

const INSERT_TEST_QUERY =
  "INSERT INTO tests (id, run_id, name, status, meta, traffic_percent, emergency_stop, seq_within_run, next_variant_seq, created_at, updated_at) VALUES (?, ?, ?, 'running', ?, 100, 0, 1, 3, ?, ?)";

const INSERT_VARIANT_QUERY =
  "INSERT INTO variants (id, test_id, name, key, is_control, weight, impressions, conversions, status, changes, claim_safety_flags, requires_review, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 50, 0, 0, 'running', ?, '[]', 0, ?, ?)";

const readAll = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly object[], CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation }),
    try: () => statement.all(),
  }).pipe(Effect.map((result) => result.results ?? []));

const readFirst = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<object | null, CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation }),
    try: () => statement.first(),
  });

const queryDomains = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly DomainRow[], CloudflareBindingError> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(DomainRowSchema))(rows).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      )
    )
  );

const queryRuns = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly TestRunRow[], CloudflareBindingError> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(TestRunRowSchema))(rows).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      )
    )
  );

const queryTests = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly TestRow[], CloudflareBindingError> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(TestRowSchema))(rows).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      )
    )
  );

const queryVariants = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly VariantRow[], CloudflareBindingError> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(VariantRowSchema))(rows).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      )
    )
  );

const queryCount = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<CountRow | null, CloudflareBindingError> =>
  readFirst(statement, operation).pipe(
    Effect.flatMap((raw) => {
      if (raw === null) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(CountRowSchema)(raw).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      );
    })
  );

const queryDailyEvents = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly DailyEventRow[]> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(DailyEventRowSchema))(rows)
    ),
    Effect.orElseSucceed((): readonly DailyEventRow[] => [])
  );

const queryTelemetryCounts = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly TelemetryCountRow[]> =>
  readAll(statement, operation).pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(TelemetryCountRowSchema))(rows)
    ),
    Effect.orElseSucceed((): readonly TelemetryCountRow[] => [])
  );

const executeRun = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<void, CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation }),
    try: () => statement.run(),
  }).pipe(Effect.asVoid);

const extractHostname = (input: string): string => {
  const trimmed = input.trim().toLowerCase();

  if (trimmed.length === 0) {
    return "";
  }

  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;

  if (!URL.canParse(candidate)) {
    return trimmed.replaceAll("/", "");
  }

  return new URL(candidate).hostname.toLowerCase();
};

const extractPathname = (input: string): string => {
  if (!URL.canParse(input)) {
    return "/";
  }

  const { pathname } = new URL(input);

  return pathname.length > 0 ? pathname : "/";
};

const isTruthyFlag = (value: number | boolean | null | undefined): boolean =>
  value === true || value === 1;

const toSafeCount = (value: number | null | undefined): number =>
  value !== null && value !== undefined && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : 0;

const firstDefined = <Value>(
  ...values: readonly (Value | undefined)[]
): Value | undefined => values.find((value) => value !== undefined);

const toStrictChangeType = (
  changeType: LegacyChange["changeType"]
): VariantChangeStrict["changeType"] => {
  if (changeType === "attribute") {
    return "attr";
  }

  return changeType ?? "text";
};

const toStrictSelectorType = (
  selectorType: LegacyChange["selectorType"]
): VariantChangeStrict["selectorType"] => {
  if (selectorType === "text") {
    return "css";
  }

  return selectorType ?? "css";
};

const toStrictChange = (item: LegacyChange): VariantChangeStrict => {
  const cssText = firstDefined(item.cssText, item.css);
  const jsCode = firstDefined(item.jsCode, item.js);
  const insertWhere = firstDefined(item.insertWhere);
  const innerHtml = firstDefined(item.innerHtml);
  const insertHtml = firstDefined(item.insertHtml);

  let result: VariantChangeStrict = {
    applyTiming: item.applyTiming ?? "immediate",
    changeType: toStrictChangeType(item.changeType),
    enabled: item.enabled ?? true,
    once: item.once ?? true,
    selector: item.selector,
    selectorType: toStrictSelectorType(item.selectorType),
    sortOrder: item.sortOrder ?? 0,
  };

  if (cssText !== undefined) {
    result = { ...result, cssText };
  }

  if (innerHtml !== undefined) {
    result = { ...result, innerHtml };
  }

  if (insertHtml !== undefined) {
    result = { ...result, insertHtml };
  }

  if (insertWhere !== undefined) {
    result = { ...result, insertWhere };
  }

  if (jsCode !== undefined) {
    result = { ...result, jsCode };
  }

  return result;
};

const parseVariantChanges = (
  raw: string | null
): readonly VariantChangeStrict[] => {
  if (raw === null || raw.length === 0) {
    return [];
  }

  const decoded = Schema.decodeOption(LegacyChangesJson)(raw);

  return Option.isSome(decoded) ? decoded.value.map(toStrictChange) : [];
};

const parseTargetSelector = (raw: string | null): string | null => {
  if (raw === null || raw.length === 0) {
    return null;
  }

  const decoded = Schema.decodeUnknownOption(TestMetaJson)(raw);

  return Option.isSome(decoded) ? (decoded.value.targetSelector ?? null) : null;
};

const stripTags = (value: string): string =>
  value
    .replaceAll(/<[^>]*>/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();

const stripVariantLabelPrefix = (value: string): string => {
  const trimmed = value.trim();

  for (const prefix of ["Control:", "V1:", "V2:", "V3:", "Variant:"]) {
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length).trim();
    }
  }

  return trimmed;
};

const readCachedSnapshot = (
  kv: CloudflareKvNamespace,
  canonicalUrl: string
): Effect.Effect<AllocationCandidateSnapshot | null, CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation: "kv.get" }),
    try: () => kv.get(`alloc_candidates:v3:${canonicalUrl}`),
  }).pipe(
    Effect.flatMap((raw) => {
      if (raw === null || raw.length === 0) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(CachedSnapshotJson)(raw).pipe(
        Effect.map((decoded): AllocationCandidateSnapshot => decoded),
        Effect.orElseSucceed(() => null)
      );
    })
  );

const matchesRunUrl = (runUrl: string, canonicalUrl: string): boolean => {
  const normalizedRun = normalizePageUrl(runUrl);

  if (normalizedRun === canonicalUrl) {
    return true;
  }

  return (
    extractHostname(runUrl) === extractHostname(canonicalUrl) &&
    extractPathname(runUrl) === extractPathname(canonicalUrl)
  );
};

const mapCandidateVariant = (row: VariantRow): AllocationCandidateVariant => ({
  changes: parseVariantChanges(row.changes),
  conversions: toSafeCount(row.conversions),
  css: row.css ?? null,
  id: row.id,
  impressions: toSafeCount(row.impressions),
  isControl: isTruthyFlag(row.is_control),
  js: row.js ?? null,
  key: row.key,
});

const orderVariantsForMode = (
  rows: readonly VariantRow[],
  mode: "running" | "winner"
): readonly AllocationCandidateVariant[] => {
  const mapped = rows.map(mapCandidateVariant);

  if (mode !== "winner") {
    return mapped;
  }

  const winnerRow = rows.find((row) => row.status === "winner");

  if (winnerRow === undefined) {
    return mapped;
  }

  return [
    mapCandidateVariant(winnerRow),
    ...mapped.filter((variant) => variant.id !== winnerRow.id),
  ];
};

const loadSnapshotFromD1 = Effect.fn("cloudflareEnv.loadSnapshotFromD1")(
  function* loadSnapshotFromD1(db: CloudflareD1Database, canonicalUrl: string) {
    const targetHost = extractHostname(canonicalUrl);

    const domains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.domains"
    );

    const domain = domains.find(
      (candidate) => extractHostname(candidate.host) === targetHost
    );

    if (domain === undefined) {
      return null;
    }

    const runs = yield* queryRuns(
      db
        .prepare(
          "SELECT id, url, status FROM test_runs WHERE domain_id = ? AND status = 'running' ORDER BY created_at DESC LIMIT 10"
        )
        .bind(domain.id),
      "d1.runs"
    );

    const run = runs.find((candidate) =>
      matchesRunUrl(candidate.url, canonicalUrl)
    );

    if (run === undefined) {
      return null;
    }

    const testRows = yield* queryTests(
      db
        .prepare(
          "SELECT id, name, status, meta FROM tests WHERE run_id = ? AND status IN ('running', 'winner') AND emergency_stop = 0 ORDER BY seq_within_run ASC"
        )
        .bind(run.id),
      "d1.tests"
    );

    const tests: AllocationCandidateTest[] = [];

    for (const testRow of testRows) {
      const variantRows = yield* queryVariants(
        db
          .prepare(
            "SELECT id, key, name, is_control, css, js, impressions, conversions, status, changes FROM variants WHERE test_id = ? AND (status IN ('running', 'winner') OR is_control = 1) ORDER BY is_control DESC, created_at ASC"
          )
          .bind(testRow.id),
        "d1.variants"
      );

      if (variantRows.length > 0) {
        const mode: "running" | "winner" =
          testRow.status === "winner" ? "winner" : "running";

        tests.push({
          id: testRow.id,
          mode,
          selector: parseTargetSelector(testRow.meta),
          variants: orderVariantsForMode(variantRows, mode),
        });
      }
    }

    const generatedAt = DateTime.toEpochMillis(yield* DateTime.now);

    const snapshot: AllocationCandidateSnapshot = {
      domainId: domain.id,
      generatedAt,
      killSwitchActive: isTruthyFlag(domain.kill_switch_active),
      runId: run.id,
      schemaVersion: 3,
      tests,
      url: canonicalUrl,
    };

    return snapshot;
  }
);

const persistEventToD1 = Effect.fn("cloudflareEnv.persistEventToD1")(
  function* persistEventToD1(env: CloudflareWorkerEnv, event: EventIngest) {
    const db = env.DB;

    if (db === undefined) {
      return;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
    const nonce = yield* Random.nextIntBetween(100_000, 999_999);
    const eventId = `evt-${nowMs}-${nonce}`;

    yield* executeRun(
      db
        .prepare(
          "INSERT INTO analytics_events (id, test_id, variant_id, session_id, event_type, page_url, referrer, user_agent, metadata, revenue, created_at, updated_at, visitor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(
          eventId,
          event.test_id ?? null,
          event.variant_id ?? null,
          event.session_id,
          event.event_type,
          event.page_url,
          event.referrer ?? "",
          event.user_agent ?? "",
          "{}",
          event.revenue ?? 0,
          nowMs,
          nowMs,
          event.visitor_id ?? ""
        ),
      "d1.insertEvent"
    );

    const variantId = event.variant_id;

    if (variantId !== undefined && variantId !== null && variantId.length > 0) {
      if (event.event_type === "impression") {
        yield* executeRun(
          db
            .prepare(
              "UPDATE variants SET impressions = impressions + 1, updated_at = ? WHERE id = ?"
            )
            .bind(nowMs, variantId),
          "d1.incrementImpressions"
        );
      }

      if (event.event_type === "conversion" || event.event_type === "click") {
        yield* executeRun(
          db
            .prepare(
              "UPDATE variants SET conversions = conversions + 1, updated_at = ? WHERE id = ?"
            )
            .bind(nowMs, variantId),
          "d1.incrementConversions"
        );
      }
    }

    if (env.AB_EVENTS_WAE !== undefined) {
      env.AB_EVENTS_WAE.writeDataPoint({
        blobs: [
          event.event_type,
          event.page_url,
          event.test_id ?? "",
          event.variant_id ?? "",
          event.session_id,
        ],
        doubles: [event.revenue ?? 0, 1],
        indexes: [event.test_id ?? event.page_url],
      });
    }
  }
);

const conversionRatePct = (impressions: number, conversions: number): number =>
  impressions > 0 ? Math.round((conversions / impressions) * 1000) / 10 : 0;

const pickBestTreatment = (
  variants: readonly VariantRow[],
  control: VariantRow
): VariantRow => {
  const candidates = variants.filter((variant) => variant.id !== control.id);
  const [first] = candidates;

  if (first === undefined) {
    return control;
  }

  let best = first;

  for (const candidate of candidates.slice(1)) {
    const candidateRate = conversionRatePct(
      toSafeCount(candidate.impressions),
      toSafeCount(candidate.conversions)
    );

    const bestRate = conversionRatePct(
      toSafeCount(best.impressions),
      toSafeCount(best.conversions)
    );

    if (
      candidateRate > bestRate ||
      (candidateRate === bestRate &&
        toSafeCount(candidate.impressions) > toSafeCount(best.impressions))
    ) {
      best = candidate;
    }
  }

  return best;
};

const extractVariantCopy = (variant: VariantRow): string => {
  const changes = parseVariantChanges(variant.changes);
  const firstHtml = changes[0]?.innerHtml ?? "";
  const cleanedHtml = stripTags(firstHtml);

  if (cleanedHtml.length > 0) {
    return cleanedHtml;
  }

  return stripVariantLabelPrefix(variant.name);
};

const mapExperimentStatus = (status: string): ExperimentStatusValue => {
  if (status === "winner") {
    return "winner";
  }

  if (status === "running") {
    return "testing";
  }

  return "stopped";
};

const formatLiftLabel = (
  originalRate: number,
  variantRate: number,
  visitors: number,
  status: ExperimentStatusValue
): string => {
  if (originalRate > 0 && visitors >= MIN_LIFT_VISITORS) {
    const lift = ((variantRate - originalRate) / originalRate) * 100;
    const rounded = Math.round(lift * 10) / 10;
    const prefix = rounded >= 0 ? "+" : "";

    return `${prefix}${rounded.toFixed(1)}%`;
  }

  return status === "testing" ? "Collecting" : "0.0%";
};

interface DayBucket {
  controlConversions: number;
  controlImpressions: number;
  variantConversions: number;
  variantImpressions: number;
}

interface TelemetryTotals {
  readonly clsSpikes: number;
  readonly jsErrors: number;
}

const emptyDayBucket = (): DayBucket => ({
  controlConversions: 0,
  controlImpressions: 0,
  variantConversions: 0,
  variantImpressions: 0,
});

const recordDayBucketEvent = (
  bucket: DayBucket,
  row: DailyEventRow,
  controlId: string,
  treatmentId: string
): void => {
  const count = toSafeCount(row.cnt);

  if (count === 0) {
    return;
  }

  const isConversion =
    row.event_type === "conversion" || row.event_type === "click";

  if (row.variant_id === controlId) {
    if (row.event_type === "impression") {
      bucket.controlImpressions += count;
    } else if (isConversion) {
      bucket.controlConversions += count;
    }

    return;
  }

  if (row.variant_id === treatmentId) {
    if (row.event_type === "impression") {
      bucket.variantImpressions += count;
    } else if (isConversion) {
      bucket.variantConversions += count;
    }
  }
};

const buildDailyTrend = (
  rows: readonly DailyEventRow[],
  controlId: string,
  treatmentId: string
): readonly DailyConversionPointValue[] => {
  const buckets = new Map<string, DayBucket>();

  for (const row of rows) {
    const day = row.day?.trim() ?? "";

    if (day.length > 0) {
      const existing = buckets.get(day) ?? emptyDayBucket();

      recordDayBucketEvent(existing, row, controlId, treatmentId);
      buckets.set(day, existing);
    }
  }

  const sortedDays = [...buckets.keys()]
    .toSorted((left, right) => left.localeCompare(right))
    .slice(-MAX_DAILY_TREND_POINTS);

  const points: DailyConversionPointValue[] = [];

  for (const day of sortedDays) {
    const bucket = buckets.get(day);

    if (bucket !== undefined) {
      points.push({
        controlRate: conversionRatePct(
          bucket.controlImpressions,
          bucket.controlConversions
        ),
        day,
        variantRate: conversionRatePct(
          bucket.variantImpressions,
          bucket.variantConversions
        ),
      });
    }
  }

  return points;
};

const summarizeTelemetryCounts = (
  rows: readonly TelemetryCountRow[]
): TelemetryTotals => {
  let jsErrors = 0;
  let clsSpikes = 0;

  for (const row of rows) {
    const count = toSafeCount(row.cnt);

    if (row.event_type === "js_error") {
      jsErrors += count;
    } else if (row.event_type === "cls_spike") {
      clsSpikes += count;
    }
  }

  return { clsSpikes, jsErrors };
};

const buildExperimentSummary = (
  testRow: TestRow,
  variants: readonly VariantRow[],
  dailyRows: readonly DailyEventRow[] = [],
  telemetryRows: readonly TelemetryCountRow[] = []
): ExperimentSummaryValue | null => {
  const [first] = variants;

  if (first === undefined) {
    return null;
  }

  const control =
    variants.find((variant) => isTruthyFlag(variant.is_control)) ?? first;

  const treatment = pickBestTreatment(variants, control);

  let visitors = 0;

  for (const variant of variants) {
    visitors += toSafeCount(variant.impressions);
  }

  const originalRate = conversionRatePct(
    toSafeCount(control.impressions),
    toSafeCount(control.conversions)
  );

  const variantRate = conversionRatePct(
    toSafeCount(treatment.impressions),
    toSafeCount(treatment.conversions)
  );

  const decision = decideBayesianTest(
    variants.map((variant) => ({
      conversions: toSafeCount(variant.conversions),
      impressions: toSafeCount(variant.impressions),
      isControl: isTruthyFlag(variant.is_control),
      requiresReview: isTruthyFlag(variant.requires_review),
      variantId: variant.id,
    })),
    0
  );

  const confidencePct = Match.value(decision).pipe(
    Match.when({ kind: "winner" }, (value) => Math.round(value.pBest * 100)),
    Match.when({ kind: "continue" }, (value) =>
      Math.round(value.leaderPBest * 100)
    ),
    Match.orElse(() => 50)
  );

  const status = mapExperimentStatus(testRow.status);
  const originalCopy = stripVariantLabelPrefix(control.name);
  const variantCopy = extractVariantCopy(treatment);
  const dailyTrend = buildDailyTrend(dailyRows, control.id, treatment.id);
  const telemetry = summarizeTelemetryCounts(telemetryRows);

  let summary: ExperimentSummaryValue = {
    bakeDiff: `- ${originalCopy}\n+ ${variantCopy}`,
    clsSpikes: telemetry.clsSpikes,
    confidencePct,
    id: testRow.id,
    jsErrors: telemetry.jsErrors,
    liftLabel: formatLiftLabel(originalRate, variantRate, visitors, status),
    originalCopy,
    originalRate,
    path: extractPathname(testRow.url ?? "/"),
    status,
    title: testRow.name,
    variantCopy,
    variantRate,
    visitors,
  };

  if (dailyTrend.length > 0) {
    summary = { ...summary, dailyTrend };
  }

  return summary;
};

const pickDashboardDomain = (
  domains: readonly DomainRow[],
  requestedSite: string | null
): DomainRow | undefined => {
  if (requestedSite !== null && requestedSite.trim().length > 0) {
    const requestedHost = extractHostname(requestedSite);

    const matched = domains.find(
      (domain) => extractHostname(domain.host) === requestedHost
    );

    if (matched !== undefined) {
      return matched;
    }
  }

  const preferred = domains.find(
    (domain) => extractHostname(domain.host) === PREFERRED_SITE_HOST
  );

  if (preferred !== undefined) {
    return preferred;
  }

  return domains.find(
    (domain) => !extractHostname(domain.host).endsWith("example.com")
  );
};

export const isOwnerOrAdmin = (
  domainOwnerId: string | null | undefined,
  userId: string,
  isAdmin: boolean
): boolean =>
  isAdmin ||
  (domainOwnerId !== null &&
    domainOwnerId !== undefined &&
    domainOwnerId === userId);

const visibleDomains = (
  domains: readonly DomainRow[],
  viewer: DashboardViewer | null
): readonly DomainRow[] => {
  if (viewer === null || viewer.isAdmin) {
    return domains;
  }

  return domains.filter((domain) => domain.owner_id === viewer.userId);
};

const deriveDashboardStatus = (
  killSwitchActive: boolean,
  experiments: readonly ExperimentSummaryValue[]
): DashboardStatusValue => {
  if (killSwitchActive) {
    return "kill_switched";
  }

  if (experiments.some((experiment) => experiment.status === "winner")) {
    return "winner_ready";
  }

  if (experiments.some((experiment) => experiment.status === "testing")) {
    return "healthy";
  }

  return "empty";
};

const collectSites = (domains: readonly DomainRow[]): readonly string[] => {
  const seen = new Set<string>();
  const hosts: string[] = [];

  for (const item of domains) {
    const host = extractHostname(item.host);

    if (host.length > 0 && !seen.has(host)) {
      seen.add(host);
      hosts.push(host);
    }
  }

  return hosts;
};

const loadDashboardFromD1 = Effect.fn("cloudflareEnv.loadDashboardFromD1")(
  function* loadDashboardFromD1(
    db: CloudflareD1Database,
    requestedSite: string | null,
    viewer: DashboardViewer | null
  ) {
    const allDomains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.dashboardDomains"
    );

    const domains = visibleDomains(allDomains, viewer);

    const domain = pickDashboardDomain(domains, requestedSite);

    if (domain === undefined) {
      return dashboardProps;
    }

    const siteHost = extractHostname(domain.host);
    const sites = collectSites(domains);
    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    const testRows = yield* queryTests(
      db
        .prepare(
          "SELECT t.id, t.name, t.status, t.meta, r.url FROM tests t JOIN test_runs r ON t.run_id = r.id WHERE r.domain_id = ? ORDER BY CASE t.status WHEN 'running' THEN 0 WHEN 'winner' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT ?"
        )
        .bind(domain.id, MAX_RECENT_TESTS),
      "d1.dashboardTests"
    );

    const experiments: ExperimentSummaryValue[] = [];

    for (const testRow of testRows) {
      const variants = yield* queryVariants(
        db
          .prepare(
            "SELECT id, name, key, is_control, css, js, impressions, conversions, requires_review, status, changes FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC"
          )
          .bind(testRow.id),
        "d1.dashboardVariants"
      );

      const dailyRows = yield* queryDailyEvents(
        db
          .prepare(DAILY_TREND_QUERY)
          .bind(testRow.id, nowMs - FOURTEEN_DAYS_MS),
        "d1.dashboardDailyTrend"
      );

      const telemetryRows = yield* queryTelemetryCounts(
        db.prepare(TELEMETRY_COUNTS_QUERY).bind(testRow.id),
        "d1.dashboardTelemetryCounts"
      );

      const summary = buildExperimentSummary(
        testRow,
        variants,
        dailyRows,
        telemetryRows
      );

      if (summary !== null) {
        experiments.push(summary);
      }
    }

    const weeklyRow = yield* queryCount(
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM analytics_events WHERE page_url LIKE ? AND created_at >= ?"
        )
        .bind(`%${siteHost}%`, nowMs - SEVEN_DAYS_MS),
      "d1.weeklyVisitors"
    );

    let fallbackVisitors = 0;

    for (const experiment of experiments) {
      fallbackVisitors += experiment.visitors;
    }

    const weeklyCount = toSafeCount(weeklyRow?.cnt);
    const weeklyVisitors = weeklyCount > 0 ? weeklyCount : fallbackVisitors;

    const highlighted = experiments.find(
      (experiment) =>
        experiment.status === "winner" || experiment.status === "testing"
    );

    let props: DashboardPropsValue = {
      experiments,
      headlineLift: highlighted?.liftLabel ?? "Live",
      initialStatus: deriveDashboardStatus(
        isTruthyFlag(domain.kill_switch_active),
        experiments
      ),
      siteHost,
      snippetHost: DEFAULT_SNIPPET_HOST,
      weeklyVisitors,
    };

    if (sites.length > 0) {
      props = { ...props, sites };
    }

    return props;
  }
);

const purgeSiteCache = (
  env: CloudflareWorkerEnv,
  siteHost: string,
  extraUrl?: string
): Effect.Effect<void> => {
  const kv = env.ALLOCATION_CANDIDATES_KV;

  if (kv === undefined) {
    return Effect.void;
  }

  const remove = kv.delete;

  if (remove === undefined) {
    return Effect.void;
  }

  const keys = [
    `alloc_candidates:v3:https://${siteHost}/`,
    `alloc_candidates:v3:https://${siteHost}`,
  ];

  if (extraUrl !== undefined && extraUrl.length > 0) {
    const extraKey = `alloc_candidates:v3:${extraUrl}`;

    if (!keys.includes(extraKey)) {
      keys.push(extraKey);
    }
  }

  return Effect.all(
    keys.map((key) =>
      Effect.tryPromise({
        catch: () => new CloudflareBindingError({ operation: "kv.delete" }),
        try: () => remove(key),
      }).pipe(Effect.ignore)
    )
  ).pipe(Effect.asVoid);
};

export const setDomainPaused = (
  env: CloudflareWorkerEnv | null,
  siteHost: string,
  paused: boolean
): Effect.Effect<boolean> =>
  Effect.gen(function* setDomainPausedEffect() {
    const db = env?.DB;

    if (env === null || db === undefined) {
      return false;
    }

    const targetHost = extractHostname(siteHost);

    const domains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.pauseDomains"
    );

    const domain = domains.find(
      (candidate) => extractHostname(candidate.host) === targetHost
    );

    if (domain === undefined) {
      return false;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    yield* executeRun(
      db
        .prepare(
          "UPDATE domains SET kill_switch_active = ?, kill_switch_activated_at = ?, updated_at = ? WHERE id = ?"
        )
        .bind(paused ? 1 : 0, paused ? nowMs : null, nowMs, domain.id),
      "d1.pauseDomain"
    );

    yield* purgeSiteCache(env, extractHostname(domain.host));

    return true;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare pause write failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

export const stopExperiment = (
  env: CloudflareWorkerEnv | null,
  testId: string,
  siteHost: string
): Effect.Effect<boolean> =>
  Effect.gen(function* stopExperimentEffect() {
    const db = env?.DB;

    if (env === null || db === undefined || testId.trim().length === 0) {
      return false;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    yield* executeRun(
      db
        .prepare(
          "UPDATE tests SET status = 'stopped', stopped_reason = 'manual_stop', ended_at = ?, updated_at = ? WHERE id = ?"
        )
        .bind(nowMs, nowMs, testId),
      "d1.stopExperiment"
    );

    yield* purgeSiteCache(env, extractHostname(siteHost));

    return true;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare stop write failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

export const promoteExperimentWinner = (
  env: CloudflareWorkerEnv | null,
  testId: string,
  siteHost: string
): Effect.Effect<boolean> =>
  Effect.gen(function* promoteExperimentWinnerEffect() {
    const db = env?.DB;

    if (env === null || db === undefined || testId.trim().length === 0) {
      return false;
    }

    const variants = yield* queryVariants(
      db
        .prepare(
          "SELECT id, name, key, is_control, css, js, impressions, conversions, requires_review, status, changes FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC"
        )
        .bind(testId),
      "d1.promoteVariants"
    );

    const [first] = variants;

    if (first === undefined) {
      return false;
    }

    const control =
      variants.find((variant) => isTruthyFlag(variant.is_control)) ?? first;

    const winner = pickBestTreatment(variants, control);

    if (winner.id === control.id) {
      return false;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    yield* executeRun(
      db
        .prepare(
          "UPDATE variants SET status = 'winner', updated_at = ? WHERE id = ?"
        )
        .bind(nowMs, winner.id),
      "d1.promoteVariant"
    );

    yield* executeRun(
      db
        .prepare(
          "UPDATE tests SET status = 'winner', updated_at = ? WHERE id = ?"
        )
        .bind(nowMs, testId),
      "d1.promoteTest"
    );

    yield* purgeSiteCache(env, extractHostname(siteHost));

    return true;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare promote write failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

export const registerSiteDomain = (
  env: CloudflareWorkerEnv | null,
  rawUrl: string,
  ownerId: string | null = null
): Effect.Effect<string | null> =>
  Effect.gen(function* registerSiteDomainEffect() {
    const hostname = extractHostname(rawUrl);

    if (hostname.length === 0 || !hostname.includes(".")) {
      return null;
    }

    const db = env?.DB;

    if (env === null || db === undefined) {
      return hostname;
    }

    const domains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.registerDomains"
    );

    const existing = domains.find(
      (domain) => extractHostname(domain.host) === hostname
    );

    if (existing !== undefined) {
      return hostname;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
    const nonce = yield* Random.nextIntBetween(100_000, 999_999);
    const id = `dom-${nowMs}-${nonce}`;

    yield* executeRun(
      db
        .prepare(
          "INSERT INTO domains (id, host, name, owner_id, kill_switch_active, next_run_seq, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, ?, ?)"
        )
        .bind(id, `https://${hostname}/`, hostname, ownerId, nowMs, nowMs),
      "d1.registerDomain"
    );

    return hostname;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare register write failed (${failure.operation})`
      ).pipe(Effect.as(null))
    )
  );

interface ValidatedLaunchInput {
  readonly originalCopy: string;
  readonly pagePath: string;
  readonly selector: string;
  readonly siteHost: string;
  readonly title: string;
  readonly variantCopy: string;
}

const normalizeExperimentPath = (rawPath: string | undefined): string => {
  const trimmed = (rawPath ?? "").trim();

  if (trimmed.length === 0 || trimmed === "/") {
    return "/";
  }

  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const stripped = withSlash.replace(/\/+$/u, "");

  return stripped.length > 0 ? stripped : "/";
};

const validateLaunchInput = (
  input: LaunchExperimentInput
): ValidatedLaunchInput | null => {
  const siteHost = extractHostname(input.siteHost);
  const title = input.title.trim();
  const selector = input.selector.trim();
  const originalCopy = input.originalCopy.trim();
  const variantCopy = input.variantCopy.trim();

  if (
    siteHost.length === 0 ||
    title.length === 0 ||
    selector.length === 0 ||
    originalCopy.length === 0 ||
    variantCopy.length === 0
  ) {
    return null;
  }

  return {
    originalCopy,
    pagePath: normalizeExperimentPath(input.path),
    selector,
    siteHost,
    title,
    variantCopy,
  };
};

const buildLaunchChangesJson = (
  selector: string,
  variantCopy: string
): string =>
  JSON.stringify([
    {
      applyTiming: "immediate",
      changeType: "text",
      enabled: true,
      innerHtml: variantCopy,
      once: true,
      selector,
      selectorType: "css",
      sortOrder: 0,
    },
  ]);

export const launchExperiment = (
  env: CloudflareWorkerEnv | null,
  input: LaunchExperimentInput,
  viewer: DashboardViewer | null = null
): Effect.Effect<boolean> =>
  Effect.gen(function* launchExperimentEffect() {
    const db = env?.DB;
    const validated = validateLaunchInput(input);

    if (env === null || db === undefined || validated === null) {
      return false;
    }

    const domains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.launchDomains"
    );

    const domain = domains.find(
      (candidate) => extractHostname(candidate.host) === validated.siteHost
    );

    if (domain === undefined) {
      return false;
    }

    if (
      viewer !== null &&
      !isOwnerOrAdmin(domain.owner_id, viewer.userId, viewer.isAdmin)
    ) {
      return false;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
    const nonce = yield* Random.nextIntBetween(100_000, 999_999);
    const runId = `run-${nowMs}-${nonce}`;
    const testId = `tst-${nowMs}-${nonce}`;
    const controlId = `var-${nowMs}-${nonce}-c`;
    const variantId = `var-${nowMs}-${nonce}-v1`;
    const rawPageUrl = `https://${validated.siteHost}${validated.pagePath}`;
    const pageUrl = normalizePageUrl(rawPageUrl) ?? rawPageUrl;
    const metaJson = JSON.stringify({ targetSelector: validated.selector });

    const changesJson = buildLaunchChangesJson(
      validated.selector,
      validated.variantCopy
    );

    yield* executeRun(
      db
        .prepare(INSERT_TEST_RUN_QUERY)
        .bind(
          runId,
          domain.id,
          pageUrl,
          validated.title,
          `r${nonce}`,
          runId,
          nowMs,
          nowMs
        ),
      "d1.launchRun"
    );

    yield* executeRun(
      db
        .prepare(INSERT_TEST_QUERY)
        .bind(testId, runId, validated.title, metaJson, nowMs, nowMs),
      "d1.launchTest"
    );

    yield* executeRun(
      db
        .prepare(INSERT_VARIANT_QUERY)
        .bind(
          controlId,
          testId,
          `Control: ${validated.originalCopy}`,
          "control",
          1,
          "[]",
          nowMs,
          nowMs
        ),
      "d1.launchControlVariant"
    );

    yield* executeRun(
      db
        .prepare(INSERT_VARIANT_QUERY)
        .bind(
          variantId,
          testId,
          `V1: ${validated.variantCopy}`,
          "v1",
          0,
          changesJson,
          nowMs,
          nowMs
        ),
      "d1.launchTreatmentVariant"
    );

    yield* purgeSiteCache(env, validated.siteHost, pageUrl);

    return true;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare launch write failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

export const canManageSite = (
  env: CloudflareWorkerEnv | null,
  siteHost: string,
  viewer: DashboardViewer
): Effect.Effect<boolean> =>
  Effect.gen(function* canManageSiteEffect() {
    if (viewer.isAdmin) {
      return true;
    }

    const db = env?.DB;

    if (db === undefined) {
      return false;
    }

    const targetHost = extractHostname(siteHost);

    const domains = yield* queryDomains(
      db.prepare(DOMAINS_QUERY),
      "d1.ownerDomains"
    );

    const domain = domains.find(
      (candidate) => extractHostname(candidate.host) === targetHost
    );

    return isOwnerOrAdmin(domain?.owner_id, viewer.userId, false);
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare owner read failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

const queryOwner = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<OwnerRow | null, CloudflareBindingError> =>
  readFirst(statement, operation).pipe(
    Effect.flatMap((raw) => {
      if (raw === null) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(OwnerRowSchema)(raw).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new CloudflareBindingError({ operation }))
      );
    })
  );

export const canManageTest = (
  env: CloudflareWorkerEnv | null,
  testId: string,
  viewer: DashboardViewer
): Effect.Effect<boolean> =>
  Effect.gen(function* canManageTestEffect() {
    if (viewer.isAdmin) {
      return true;
    }

    const db = env?.DB;

    if (db === undefined || testId.trim().length === 0) {
      return false;
    }

    const row = yield* queryOwner(
      db.prepare(TEST_OWNER_QUERY).bind(testId),
      "d1.testOwner"
    );

    return isOwnerOrAdmin(row?.owner_id, viewer.userId, false);
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare test owner read failed (${failure.operation})`
      ).pipe(Effect.as(false))
    )
  );

const shouldTripCircuitBreaker = (telemetry: TelemetryTotals): boolean =>
  telemetry.jsErrors >= CIRCUIT_BREAKER_THRESHOLD ||
  telemetry.clsSpikes >= CIRCUIT_BREAKER_THRESHOLD;

const evaluateRunningTest = Effect.fn("cloudflareEnv.evaluateRunningTest")(
  function* evaluateRunningTest(
    env: CloudflareWorkerEnv,
    db: CloudflareD1Database,
    testRow: TestRow
  ) {
    const telemetryRows = yield* queryTelemetryCounts(
      db.prepare(TELEMETRY_COUNTS_QUERY).bind(testRow.id),
      "d1.scheduledTelemetryCounts"
    );

    const telemetry = summarizeTelemetryCounts(telemetryRows);

    if (shouldTripCircuitBreaker(telemetry)) {
      const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

      yield* executeRun(
        db
          .prepare(
            "UPDATE tests SET status = 'stopped', emergency_stop = 1, stopped_reason = 'safety_circuit_breaker', updated_at = ? WHERE id = ?"
          )
          .bind(nowMs, testRow.id),
        "d1.scheduledCircuitBreaker"
      );

      yield* purgeSiteCache(
        env,
        extractHostname(testRow.url ?? ""),
        testRow.url ?? ""
      );
      yield* Effect.logWarning(
        `Safety circuit breaker stopped test ${testRow.id}`
      );

      return;
    }

    const variants = yield* queryVariants(
      db
        .prepare(
          "SELECT id, name, key, is_control, css, js, impressions, conversions, requires_review, status, changes FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC"
        )
        .bind(testRow.id),
      "d1.scheduledVariants"
    );

    const decision = decideBayesianTest(
      variants.map((variant) => ({
        conversions: toSafeCount(variant.conversions),
        impressions: toSafeCount(variant.impressions),
        isControl: isTruthyFlag(variant.is_control),
        requiresReview: isTruthyFlag(variant.requires_review),
        variantId: variant.id,
      })),
      0
    );

    if (decision.kind === "winner") {
      const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

      yield* executeRun(
        db
          .prepare(
            "UPDATE variants SET status = 'winner', updated_at = ? WHERE id = ?"
          )
          .bind(nowMs, decision.variantId),
        "d1.scheduledWinnerVariant"
      );

      yield* executeRun(
        db
          .prepare(
            "UPDATE tests SET status = 'winner', updated_at = ? WHERE id = ?"
          )
          .bind(nowMs, testRow.id),
        "d1.scheduledWinnerTest"
      );

      yield* purgeSiteCache(env, extractHostname(testRow.url ?? ""));
    }
  }
);

export const runScheduledEvaluation = (
  env: CloudflareWorkerEnv | null
): Effect.Effect<number> =>
  Effect.gen(function* runScheduledEvaluationEffect() {
    const db = env?.DB;

    if (env === null || db === undefined) {
      return 0;
    }

    const testRows = yield* queryTests(
      db.prepare(
        "SELECT t.id, t.name, t.status, t.meta, r.url FROM tests t JOIN test_runs r ON t.run_id = r.id WHERE t.status = 'running' AND t.emergency_stop = 0 ORDER BY t.updated_at ASC LIMIT 25"
      ),
      "d1.scheduledTests"
    );

    for (const testRow of testRows) {
      yield* evaluateRunningTest(env, db, testRow);
    }

    yield* Effect.logInfo(
      `Scheduled evaluator checked ${testRows.length} running tests`
    );

    return testRows.length;
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare scheduled evaluation failed (${failure.operation})`
      ).pipe(Effect.as(0))
    )
  );

const noticeCopy = (notice: string | null): string =>
  Match.value(notice).pipe(
    Match.when(
      "paused",
      () => "Testing paused. Every visitor sees your original copy."
    ),
    Match.when(
      "resumed",
      () => "Testing resumed. Live allocations are active again."
    ),
    Match.when(
      "stopped",
      () => "Test stopped. Every visitor sees your original copy."
    ),
    Match.when(
      "promoted",
      () =>
        "Winner kept permanently. Every visitor now sees the winning variant."
    ),
    Match.when(
      "added",
      () =>
        "Site registered. Install the script below to start collecting live traffic."
    ),
    Match.when("launched", () => "Launched new experiment."),
    Match.when("snippet_ok", () => "Edge snippet verified live."),
    Match.when(
      "snippet_missing",
      () => "Edge snippet not found on homepage yet."
    ),
    Match.when(
      "subscribed",
      () => "Subscription active. Your 7-day trial has started."
    ),
    Match.when(
      "billing_unconfigured",
      () => "Billing checkout is not configured yet."
    ),
    Match.orElse(() => "")
  );

const attachNotice = (
  props: DashboardPropsValue,
  noticeText: string
): DashboardPropsValue => {
  if (noticeText.length === 0) {
    return props;
  }

  return { ...props, initialNotice: noticeText };
};

export const loadLiveDashboardProps = (
  env: CloudflareWorkerEnv | null,
  requestedSite: string | null,
  notice: string | null = null,
  viewer: DashboardViewer | null = null
): Effect.Effect<DashboardPropsValue> => {
  const db = env?.DB;
  const noticeText = noticeCopy(notice);

  if (env === null || db === undefined) {
    return Effect.succeed(attachNotice(dashboardProps, noticeText));
  }

  return loadDashboardFromD1(db, requestedSite, viewer).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare dashboard read failed (${failure.operation})`
      ).pipe(Effect.as(dashboardProps))
    ),
    Effect.map((props) => attachNotice(props, noticeText))
  );
};

export const loadBakeDiff = (
  env: CloudflareWorkerEnv | null,
  testId: string
): Effect.Effect<BakeDiffExport | null> => {
  const db = env?.DB;

  if (env === null || db === undefined || testId.trim().length === 0) {
    return Effect.succeed(null);
  }

  return Effect.gen(function* loadBakeDiffEffect() {
    const testRows = yield* queryTests(
      db
        .prepare(
          "SELECT t.id, t.name, t.status, t.meta, r.url FROM tests t JOIN test_runs r ON t.run_id = r.id WHERE t.id = ?"
        )
        .bind(testId),
      "d1.bakeDiffTest"
    );

    const [testRow] = testRows;

    if (testRow === undefined) {
      return null;
    }

    const variants = yield* queryVariants(
      db
        .prepare(
          "SELECT id, name, key, is_control, css, js, impressions, conversions, requires_review, status, changes FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC"
        )
        .bind(testRow.id),
      "d1.bakeDiffVariants"
    );

    const summary = buildExperimentSummary(testRow, variants);

    if (summary === null) {
      return null;
    }

    return {
      bakeDiff: summary.bakeDiff,
      confidencePct: summary.confidencePct,
      originalCopy: summary.originalCopy,
      testId: summary.id,
      title: summary.title,
      variantCopy: summary.variantCopy,
    };
  }).pipe(
    Effect.catchTag("CloudflareBindingError", (failure) =>
      Effect.logWarning(
        `Cloudflare bake diff read failed (${failure.operation})`
      ).pipe(Effect.as(null))
    )
  );
};

export const createCloudflareEdgeApiDeps = (
  env: CloudflareWorkerEnv | null,
  baseDeps: EdgeApiDeps = defaultEdgeApiDeps
): EdgeApiDeps => {
  const db = env?.DB;

  if (env === null || db === undefined) {
    return baseDeps;
  }

  return {
    getBakeDiff: (testId) => loadBakeDiff(env, testId),
    getSnapshot: (canonicalUrl) =>
      Effect.gen(function* resolveSnapshot() {
        if (env.ALLOCATION_CANDIDATES_KV !== undefined) {
          const cached = yield* readCachedSnapshot(
            env.ALLOCATION_CANDIDATES_KV,
            canonicalUrl
          );

          if (cached !== null) {
            return cached;
          }
        }

        return yield* loadSnapshotFromD1(db, canonicalUrl);
      }).pipe(
        Effect.catchTag("CloudflareBindingError", (failure) =>
          Effect.logWarning(
            `Cloudflare snapshot read failed (${failure.operation})`
          ).pipe(Effect.as(null))
        )
      ),
    nowIso: baseDeps.nowIso,
    recordEvent: (event) =>
      persistEventToD1(env, event).pipe(
        Effect.catchTag("CloudflareBindingError", (failure) =>
          Effect.logWarning(
            `Cloudflare event write failed (${failure.operation})`
          )
        )
      ),
    sdkBody: baseDeps.sdkBody,
  };
};
