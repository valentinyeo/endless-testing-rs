import { normalizePageUrl } from "@endless-testing/core/allocations";
import type {
  AllocationCandidateSnapshot,
  AllocationCandidateTest,
  AllocationCandidateVariant,
  EventIngest,
} from "@endless-testing/core/allocations";
import { decideBayesianTest } from "@endless-testing/core/autonomous";
import { Data, DateTime, Effect, Option, Random, Schema } from "effect";

import type {
  DashboardPropsValue,
  DashboardStatusValue,
  ExperimentStatusValue,
  ExperimentSummaryValue,
} from "../client/dashboard/model.js";
import { dashboardProps } from "./dashboard-page.js";
import { defaultEdgeApiDeps } from "./edge-api.js";
import type { EdgeApiDeps } from "./edge-api.js";

export interface CloudflareD1Result<Row> {
  readonly results?: readonly Row[];
}

export interface CloudflareD1RunResult {
  readonly success?: boolean;
}

export interface CloudflareD1PreparedStatement {
  readonly all: <Row>() => Promise<CloudflareD1Result<Row>>;
  readonly bind: (
    ...values: readonly unknown[]
  ) => CloudflareD1PreparedStatement;
  readonly first: <Row>() => Promise<Row | null>;
  readonly run: () => Promise<CloudflareD1RunResult>;
}

export interface CloudflareD1Database {
  readonly prepare: (query: string) => CloudflareD1PreparedStatement;
}

export interface CloudflareKvNamespace {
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
  readonly DB?: CloudflareD1Database;
}

class CloudflareBindingError extends Data.TaggedError("CloudflareBindingError")<{
  readonly operation: string;
}> {}

interface DomainRow {
  readonly host: string;
  readonly id: string;
  readonly kill_switch_active: number | boolean | null;
  readonly name: string | null;
}

interface TestRunRow {
  readonly id: string;
  readonly status: string;
  readonly url: string;
}

interface TestRow {
  readonly id: string;
  readonly meta: string | null;
  readonly name: string;
  readonly status: string;
  readonly url?: string;
}

interface VariantRow {
  readonly changes: string | null;
  readonly conversions: number | null;
  readonly css: string | null;
  readonly id: string;
  readonly impressions: number | null;
  readonly is_control: number | boolean | null;
  readonly js: string | null;
  readonly key: string;
  readonly name: string;
  readonly requires_review?: number | boolean | null;
  readonly status: string | null;
}

interface CountRow {
  readonly cnt: number | null;
}

const VariantChangeWireSchema = Schema.Struct({
  changeType: Schema.Literals(["text", "html", "css", "js", "attribute"]),
  css: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  innerHtml: Schema.optionalKey(Schema.String),
  js: Schema.optionalKey(Schema.String),
  selector: Schema.NonEmptyString,
  selectorType: Schema.Literals(["css", "xpath", "text"]),
});

const VariantChangesJson = Schema.fromJsonString(
  Schema.Array(VariantChangeWireSchema)
);

const TestMetaJson = Schema.fromJsonString(
  Schema.Struct({
    targetSelector: Schema.optionalKey(Schema.NullOr(Schema.String)),
  })
);

const CachedVariantSchema = Schema.Struct({
  changes: Schema.Array(VariantChangeWireSchema),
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

const MIN_LIFT_VISITORS = 20;

const MAX_RECENT_TESTS = 8;

const DEFAULT_SNIPPET_HOST = "appbe.endlesstesting.ai";

const PREFERRED_SITE_HOST = "valentinyeo.com";

const queryAll = <Row>(
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<readonly Row[], CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation }),
    try: () => statement.all<Row>(),
  }).pipe(Effect.map((result) => result.results ?? []));

const queryFirst = <Row>(
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<Row | null, CloudflareBindingError> =>
  Effect.tryPromise({
    catch: () => new CloudflareBindingError({ operation }),
    try: () => statement.first<Row>(),
  });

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

  const pathname = new URL(input).pathname;

  return pathname.length > 0 ? pathname : "/";
};

const isTruthyFlag = (value: number | boolean | null | undefined): boolean =>
  value === true || value === 1;

const toSafeCount = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : 0;

const parseVariantChanges = (raw: string | null) => {
  if (raw === null || raw.length === 0) {
    return [];
  }

  const decoded = Schema.decodeUnknownOption(VariantChangesJson)(raw);

  return Option.isSome(decoded) ? decoded.value : [];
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
        Effect.catch(() => Effect.succeed(null))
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
  css: row.css,
  id: row.id,
  impressions: toSafeCount(row.impressions),
  isControl: isTruthyFlag(row.is_control),
  js: row.js,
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

    const domains = yield* queryAll<DomainRow>(
      db.prepare("SELECT id, host, name, kill_switch_active FROM domains"),
      "d1.domains"
    );

    const domain = domains.find(
      (candidate) => extractHostname(candidate.host) === targetHost
    );

    if (domain === undefined) {
      return null;
    }

    const runs = yield* queryAll<TestRunRow>(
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

    const testRows = yield* queryAll<TestRow>(
      db
        .prepare(
          "SELECT id, name, status, meta FROM tests WHERE run_id = ? AND status IN ('running', 'winner') AND emergency_stop = 0 ORDER BY seq_within_run ASC"
        )
        .bind(run.id),
      "d1.tests"
    );

    const tests: AllocationCandidateTest[] = [];

    for (const testRow of testRows) {
      const variantRows = yield* queryAll<VariantRow>(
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

    if (
      variantId !== undefined &&
      variantId !== null &&
      variantId.length > 0
    ) {
      if (
        event.event_type === "impression" ||
        event.event_type === "variant_applied"
      ) {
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

export const createCloudflareEdgeApiDeps = (
  env: CloudflareWorkerEnv | null,
  baseDeps: EdgeApiDeps = defaultEdgeApiDeps
): EdgeApiDeps => {
  const db = env?.DB;

  if (env === null || db === undefined) {
    return baseDeps;
  }

  return {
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
        Effect.catchTag("CloudflareBindingError", (error) =>
          Effect.logWarning(
            `Cloudflare snapshot read failed (${error.operation})`
          ).pipe(Effect.as(null))
        )
      ),
    nowIso: baseDeps.nowIso,
    recordEvent: (event) =>
      persistEventToD1(env, event).pipe(
        Effect.catchTag("CloudflareBindingError", (error) =>
          Effect.logWarning(
            `Cloudflare event write failed (${error.operation})`
          )
        )
      ),
    sdkBody: baseDeps.sdkBody,
  };
};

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

const buildExperimentSummary = (
  testRow: TestRow,
  variants: readonly VariantRow[]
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

  const confidencePct =
    decision.kind === "winner"
      ? Math.round(decision.pBest * 100)
      : decision.kind === "continue"
        ? Math.round(decision.leaderPBest * 100)
        : 50;

  const status = mapExperimentStatus(testRow.status);
  const originalCopy = stripVariantLabelPrefix(control.name);
  const variantCopy = extractVariantCopy(treatment);

  return {
    bakeDiff: `- ${originalCopy}\n+ ${variantCopy}`,
    confidencePct,
    id: testRow.id,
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

const loadDashboardFromD1 = Effect.fn("cloudflareEnv.loadDashboardFromD1")(
  function* loadDashboardFromD1(
    db: CloudflareD1Database,
    requestedSite: string | null
  ) {
    const domains = yield* queryAll<DomainRow>(
      db.prepare("SELECT id, host, name, kill_switch_active FROM domains"),
      "d1.dashboardDomains"
    );

    const domain = pickDashboardDomain(domains, requestedSite);

    if (domain === undefined) {
      return dashboardProps;
    }

    const siteHost = extractHostname(domain.host);

    const testRows = yield* queryAll<TestRow>(
      db
        .prepare(
          "SELECT t.id, t.name, t.status, t.meta, r.url FROM tests t JOIN test_runs r ON t.run_id = r.id WHERE r.domain_id = ? ORDER BY CASE t.status WHEN 'running' THEN 0 WHEN 'winner' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT ?"
        )
        .bind(domain.id, MAX_RECENT_TESTS),
      "d1.dashboardTests"
    );

    const experiments: ExperimentSummaryValue[] = [];

    for (const testRow of testRows) {
      const variants = yield* queryAll<VariantRow>(
        db
          .prepare(
            "SELECT id, name, key, is_control, impressions, conversions, requires_review, status, changes FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC"
          )
          .bind(testRow.id),
        "d1.dashboardVariants"
      );

      const summary = buildExperimentSummary(testRow, variants);

      if (summary !== null) {
        experiments.push(summary);
      }
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    const weeklyRow = yield* queryFirst<CountRow>(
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

    const props: DashboardPropsValue = {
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

    return props;
  }
);

export const loadLiveDashboardProps = (
  env: CloudflareWorkerEnv | null,
  requestedSite: string | null
): Effect.Effect<DashboardPropsValue> => {
  const db = env?.DB;

  if (env === null || db === undefined) {
    return Effect.succeed(dashboardProps);
  }

  return loadDashboardFromD1(db, requestedSite).pipe(
    Effect.catchTag("CloudflareBindingError", (error) =>
      Effect.logWarning(
        `Cloudflare dashboard read failed (${error.operation})`
      ).pipe(Effect.as(dashboardProps))
    )
  );
};
