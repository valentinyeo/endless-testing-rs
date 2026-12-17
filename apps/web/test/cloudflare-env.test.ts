import { expect, it } from "@effect/vitest";
import { allocateFromSnapshot } from "@endless-testing/core/allocations";
import type {
  AllocationCandidateSnapshot,
  EventIngest,
} from "@endless-testing/core/allocations";
import { Effect } from "effect";

import {
  createCloudflareEdgeApiDeps,
  launchExperiment,
  loadLiveDashboardProps,
  promoteExperimentWinner,
  registerSiteDomain,
  runScheduledEvaluation,
  setDomainPaused,
  stopExperiment,
} from "../src/server/cloudflare-env.js";
import type {
  CloudflareAnalyticsDataPoint,
  CloudflareD1Database,
  CloudflareD1PreparedStatement,
  CloudflareKvNamespace,
  CloudflareWorkerEnv,
} from "../src/server/cloudflare-env.js";
import { dashboardProps } from "../src/server/dashboard-page.js";

interface DomainRow {
  readonly host: string;
  readonly id: string;
  readonly kill_switch_active: number;
  readonly name: string;
  readonly owner_id?: string | null;
}

interface TestRunRow {
  readonly id: string;
  readonly status: string;
  readonly url: string;
}

interface TestRow {
  readonly id: string;
  readonly meta: string;
  readonly name: string;
  readonly status: string;
  readonly url?: string;
}

interface VariantRow {
  readonly changes: string | null;
  readonly conversions: number;
  readonly css: string | null;
  readonly id: string;
  readonly impressions: number;
  readonly is_control: number;
  readonly js: string | null;
  readonly key: string;
  readonly name: string;
  readonly requires_review: number;
  readonly status: string;
}

interface CountRow {
  readonly cnt: number;
}

interface DailyEventRow {
  readonly cnt: number;
  readonly day: string;
  readonly event_type: string;
  readonly variant_id: string;
}

interface TelemetryCountRow {
  readonly cnt: number;
  readonly event_type: string;
}

interface RecordedStatement {
  readonly query: string;
  readonly values: readonly unknown[];
}

interface MockEnvironment {
  readonly analytics: CloudflareAnalyticsDataPoint[];
  readonly env: CloudflareWorkerEnv;
  readonly statements: RecordedStatement[];
}

interface MockOverrides {
  readonly kv?: CloudflareKvNamespace;
  readonly rowsForQuery?: (query: string) => readonly StatementRow[];
}

type StatementRow =
  | DomainRow
  | TestRunRow
  | TestRow
  | VariantRow
  | CountRow
  | DailyEventRow
  | TelemetryCountRow;

const SITE_HOST = "valentinyeo.com";

const CANONICAL_URL = `https://${SITE_HOST}/`;

const DOMAIN_ID = "domain-1";

const RUN_ID = "run-1";

const TEST_ID = "test-1";

const CACHED_SNAPSHOT_KEY = `alloc_candidates:v3:${CANONICAL_URL}`;

const TARGET_SELECTOR = "#hero h1";

const VARIANT_CHANGES = JSON.stringify([
  {
    changeType: "text",
    innerHtml: "Pricing that pays for itself.",
    selector: TARGET_SELECTOR,
    selectorType: "css",
  },
]);

const CACHED_SNAPSHOT = JSON.stringify({
  domainId: "domain-cached",
  generatedAt: 1,
  killSwitchActive: false,
  runId: "run-cached",
  schemaVersion: 3,
  tests: [
    {
      id: "test-cached",
      mode: "running",
      selector: null,
      variants: [
        {
          changes: [],
          conversions: 0,
          css: null,
          id: "variant-cached-control",
          impressions: 10,
          isControl: true,
          js: null,
          key: "control",
        },
        {
          changes: [],
          conversions: 1,
          css: null,
          id: "variant-cached-v1",
          impressions: 12,
          isControl: false,
          js: null,
          key: "v1",
        },
      ],
    },
  ],
  url: CANONICAL_URL,
});

const impressionEvent: EventIngest = {
  event_type: "impression",
  page_url: CANONICAL_URL,
  session_id: "session-1",
  test_id: TEST_ID,
  variant_id: "variant-v1",
};

const conversionEvent: EventIngest = {
  event_type: "conversion",
  page_url: CANONICAL_URL,
  session_id: "session-1",
  test_id: TEST_ID,
  variant_id: "variant-v1",
};

const domainRow = (killSwitchActive: boolean): DomainRow => ({
  host: `https://${SITE_HOST}`,
  id: DOMAIN_ID,
  kill_switch_active: killSwitchActive ? 1 : 0,
  name: "Valentinyeo",
});

const runRow = (): TestRunRow => ({
  id: RUN_ID,
  status: "running",
  url: CANONICAL_URL,
});

const experimentRow = (): TestRow => ({
  id: TEST_ID,
  meta: JSON.stringify({ targetSelector: TARGET_SELECTOR }),
  name: "Pricing headline",
  status: "running",
  url: CANONICAL_URL,
});

const variantRows = (): readonly VariantRow[] => [
  {
    changes: null,
    conversions: 8,
    css: null,
    id: "variant-control",
    impressions: 100,
    is_control: 1,
    js: null,
    key: "control",
    name: "Control: Simple pricing for growing teams.",
    requires_review: 0,
    status: "running",
  },
  {
    changes: VARIANT_CHANGES,
    conversions: 15,
    css: null,
    id: "variant-v1",
    impressions: 120,
    is_control: 0,
    js: null,
    key: "v1",
    name: "V1: Pricing that pays for itself.",
    requires_review: 0,
    status: "running",
  },
];

const rowsForQuery = (
  query: string,
  killSwitchActive: boolean
): readonly StatementRow[] => {
  if (query.includes("FROM domains")) {
    return [domainRow(killSwitchActive)];
  }

  if (query.includes("FROM test_runs")) {
    return [runRow()];
  }

  if (query.includes("FROM tests")) {
    return [experimentRow()];
  }

  if (query.includes("FROM variants")) {
    return variantRows();
  }

  if (query.includes("FROM analytics_events")) {
    return [{ cnt: 0 }];
  }

  return [];
};

const statementOf = (
  query: string,
  values: readonly unknown[],
  rows: readonly StatementRow[],
  statements: RecordedStatement[]
): CloudflareD1PreparedStatement => {
  const record = (): void => {
    statements.push({ query, values });
  };

  return {
    all: () => {
      record();

      return Promise.resolve({ results: rows });
    },
    bind: (...next) =>
      statementOf(query, [...values, ...next], rows, statements),
    first: () => Promise.resolve(null),
    run: () => {
      record();

      return Promise.resolve({ success: true });
    },
  };
};

const mockEnvironment = (
  killSwitchActive = false,
  overrides: MockOverrides = {}
): MockEnvironment => {
  const analytics: CloudflareAnalyticsDataPoint[] = [];
  const statements: RecordedStatement[] = [];

  const resolveRows =
    overrides.rowsForQuery ??
    ((query: string) => rowsForQuery(query, killSwitchActive));

  const database: CloudflareD1Database = {
    prepare: (query) => statementOf(query, [], resolveRows(query), statements),
  };

  const engine = {
    writeDataPoint: (point: CloudflareAnalyticsDataPoint): void => {
      analytics.push(point);
    },
  };

  const baseEnv: CloudflareWorkerEnv = { AB_EVENTS_WAE: engine, DB: database };

  const env =
    overrides.kv === undefined
      ? baseEnv
      : { ...baseEnv, ALLOCATION_CANDIDATES_KV: overrides.kv };

  return {
    analytics,
    env,
    statements,
  };
};

const kvWithSnapshot = (): CloudflareKvNamespace => ({
  get: (key) =>
    Promise.resolve(key === CACHED_SNAPSHOT_KEY ? CACHED_SNAPSHOT : null),
});

const allocationsOf = (
  snapshot: AllocationCandidateSnapshot | null,
  visitorId: string
) => {
  if (snapshot === null) {
    return [];
  }

  return allocateFromSnapshot(snapshot, visitorId, {});
};

const countOf = (
  statements: readonly RecordedStatement[],
  fragment: string
): number =>
  statements.filter((statement) => statement.query.includes(fragment)).length;

it.effect("resolves a sticky allocation for a live domain from d1", () =>
  Effect.gen(function* liveAllocations() {
    const mocked = mockEnvironment();
    const deps = createCloudflareEdgeApiDeps(mocked.env);
    const snapshot = yield* deps.getSnapshot(CANONICAL_URL);

    expect(snapshot?.domainId).toBe(DOMAIN_ID);
    expect(snapshot?.runId).toBe(RUN_ID);
    expect(snapshot?.killSwitchActive).toBe(false);
    expect(snapshot?.url).toBe(CANONICAL_URL);
    expect(mocked.statements.map((statement) => statement.query)).toContain(
      "SELECT id, host, name, kill_switch_active, owner_id FROM domains"
    );

    const rows = allocationsOf(snapshot, "visitor-1");

    expect(rows).toHaveLength(1);
    expect(rows[0]?.domainId).toBe(DOMAIN_ID);
    expect(rows[0]?.runId).toBe(RUN_ID);
    expect(rows[0]?.testId).toBe(TEST_ID);
  })
);

it.effect("parses variant changes and selector from d1", () =>
  Effect.gen(function* variantChanges() {
    const mocked = mockEnvironment();
    const deps = createCloudflareEdgeApiDeps(mocked.env);
    const snapshot = yield* deps.getSnapshot(CANONICAL_URL);

    const [test] = snapshot?.tests ?? [];
    const treatment = test?.variants.find((variant) => variant.key === "v1");

    expect(test?.selector).toBe(TARGET_SELECTOR);
    expect(test?.variants.map((variant) => variant.key)).toStrictEqual([
      "control",
      "v1",
    ]);
    expect(treatment?.changes[0]?.changeType).toBe("text");
    expect(treatment?.changes[0]?.innerHtml).toBe(
      "Pricing that pays for itself."
    );
    expect(treatment?.changes[0]?.selector).toBe(TARGET_SELECTOR);
    expect(treatment?.impressions).toBe(120);
    expect(treatment?.conversions).toBe(15);
  })
);

it.effect("allocates nothing while the domain kill switch is active", () =>
  Effect.gen(function* killSwitched() {
    const deps = createCloudflareEdgeApiDeps(mockEnvironment(true).env);
    const snapshot = yield* deps.getSnapshot(CANONICAL_URL);

    expect(snapshot?.killSwitchActive).toBe(true);
    expect(allocationsOf(snapshot, "visitor-1")).toStrictEqual([]);
  })
);

it.effect("prefers a valid cached kv snapshot over d1", () =>
  Effect.gen(function* cachedSnapshot() {
    const mocked = mockEnvironment();

    const deps = createCloudflareEdgeApiDeps({
      ...mocked.env,
      ALLOCATION_CANDIDATES_KV: kvWithSnapshot(),
    });

    const snapshot = yield* deps.getSnapshot(CANONICAL_URL);

    expect(snapshot?.domainId).toBe("domain-cached");
    expect(snapshot?.runId).toBe("run-cached");
    expect(snapshot?.tests.map((test) => test.id)).toStrictEqual([
      "test-cached",
    ]);
    expect(mocked.statements).toStrictEqual([]);
  })
);

it.effect("records events in d1 and the analytics engine dataset", () =>
  Effect.gen(function* recordEvents() {
    const mocked = mockEnvironment();
    const deps = createCloudflareEdgeApiDeps(mocked.env);

    yield* deps.recordEvent(impressionEvent);
    yield* deps.recordEvent(conversionEvent);

    expect(countOf(mocked.statements, "INSERT INTO analytics_events")).toBe(2);
    expect(countOf(mocked.statements, "impressions = impressions + 1")).toBe(1);
    expect(countOf(mocked.statements, "conversions = conversions + 1")).toBe(1);
    expect(mocked.analytics.map((point) => point.blobs?.[0])).toStrictEqual([
      "impression",
      "conversion",
    ]);
    expect(
      mocked.statements.some((statement) =>
        statement.values.includes("variant-v1")
      )
    ).toBe(true);
  })
);

it.effect("loads live dashboard props from d1 with a static fallback", () =>
  Effect.gen(function* liveDashboard() {
    const mocked = mockEnvironment();
    const props = yield* loadLiveDashboardProps(mocked.env, SITE_HOST);

    expect(props.siteHost).toBe(SITE_HOST);
    expect(props.initialStatus).toBe("healthy");
    expect(props.experiments.map((experiment) => experiment.id)).toStrictEqual([
      TEST_ID,
    ]);
    expect(props.weeklyVisitors).toBe(220);

    const fallback = yield* loadLiveDashboardProps(null, null);

    expect(fallback).toStrictEqual(dashboardProps);
  })
);

interface KvRecorder {
  readonly deleted: string[];
  readonly kv: CloudflareKvNamespace;
}

const kvRecorder = (): KvRecorder => {
  const deleted: string[] = [];

  return {
    deleted,
    kv: {
      delete: (key: string) => {
        deleted.push(key);

        return Promise.resolve();
      },
      get: () => Promise.resolve(null),
    },
  };
};

const scheduledRowsForQuery = (query: string): readonly StatementRow[] => {
  if (query.includes("FROM tests")) {
    return [experimentRow()];
  }

  if (query.includes("FROM variants")) {
    return variantRows().map((row) =>
      row.is_control === 1
        ? { ...row, conversions: 5, impressions: 100 }
        : { ...row, conversions: 50, impressions: 100 }
    );
  }

  return [];
};

it.effect("pausing a domain writes the kill switch and purges kv", () =>
  Effect.gen(function* pauseDomain() {
    const recorder = kvRecorder();
    const mocked = mockEnvironment(false, { kv: recorder.kv });
    const paused = yield* setDomainPaused(mocked.env, SITE_HOST, true);

    const update = mocked.statements.find((statement) =>
      statement.query.includes("UPDATE domains SET kill_switch_active")
    );

    expect(paused).toBe(true);
    expect(update?.values).toStrictEqual([
      1,
      expect.any(Number),
      expect.any(Number),
      DOMAIN_ID,
    ]);
    expect(recorder.deleted).toStrictEqual([
      CACHED_SNAPSHOT_KEY,
      `alloc_candidates:v3:https://${SITE_HOST}`,
    ]);
  })
);

it.effect("stopping a test writes the stopped status", () =>
  Effect.gen(function* stopTest() {
    const mocked = mockEnvironment();
    const stopped = yield* stopExperiment(mocked.env, TEST_ID, SITE_HOST);

    const update = mocked.statements.find((statement) =>
      statement.query.includes("UPDATE tests SET status = 'stopped'")
    );

    expect(stopped).toBe(true);
    expect(update?.values).toStrictEqual([
      expect.any(Number),
      expect.any(Number),
      TEST_ID,
    ]);
  })
);

it.effect("promoting a test keeps the best treatment", () =>
  Effect.gen(function* promoteWinner() {
    const recorder = kvRecorder();
    const mocked = mockEnvironment(false, { kv: recorder.kv });

    const promoted = yield* promoteExperimentWinner(
      mocked.env,
      TEST_ID,
      SITE_HOST
    );

    const variantUpdate = mocked.statements.find((statement) =>
      statement.query.includes("UPDATE variants SET status = 'winner'")
    );

    expect(promoted).toBe(true);
    expect(variantUpdate?.values).toStrictEqual([
      expect.any(Number),
      "variant-v1",
    ]);
    expect(recorder.deleted).toHaveLength(2);
  })
);

it.effect("registering a new site records its owner and returns the host", () =>
  Effect.gen(function* registerSite() {
    const mocked = mockEnvironment();

    const hostname = yield* registerSiteDomain(
      mocked.env,
      "https://new.example/",
      "user-owner"
    );

    const insert = mocked.statements.find((statement) =>
      statement.query.includes("INSERT INTO domains")
    );

    expect(hostname).toBe("new.example");
    expect(insert?.values).toStrictEqual([
      expect.any(String),
      "https://new.example/",
      "new.example",
      "user-owner",
      expect.any(Number),
      expect.any(Number),
    ]);
  })
);

it.effect("registering a known site does not insert a duplicate", () =>
  Effect.gen(function* registerKnownSite() {
    const mocked = mockEnvironment();
    const hostname = yield* registerSiteDomain(mocked.env, SITE_HOST);

    expect(hostname).toBe(SITE_HOST);
    expect(countOf(mocked.statements, "INSERT INTO domains")).toBe(0);
  })
);

it.effect("the scheduled evaluator promotes running tests", () =>
  Effect.gen(function* scheduledEvaluator() {
    const recorder = kvRecorder();

    const mocked = mockEnvironment(false, {
      kv: recorder.kv,
      rowsForQuery: scheduledRowsForQuery,
    });

    const checked = yield* runScheduledEvaluation(mocked.env);

    const variantUpdate = mocked.statements.find((statement) =>
      statement.query.includes("UPDATE variants SET status = 'winner'")
    );

    const testUpdate = mocked.statements.find((statement) =>
      statement.query.includes("UPDATE tests SET status = 'winner'")
    );

    expect(checked).toBe(1);
    expect(variantUpdate?.values).toStrictEqual([
      expect.any(Number),
      "variant-v1",
    ]);
    expect(testUpdate?.values).toStrictEqual([expect.any(Number), TEST_ID]);
    expect(recorder.deleted).toHaveLength(2);
  })
);

const trendRowsForQuery = (query: string): readonly StatementRow[] => {
  if (query.includes("FROM domains")) {
    return [
      domainRow(false),
      {
        host: "https://second.example.net/",
        id: "domain-2",
        kill_switch_active: 0,
        name: "Second",
      },
    ];
  }

  if (query.includes("FROM tests")) {
    return [experimentRow()];
  }

  if (query.includes("FROM variants")) {
    return variantRows();
  }

  if (query.includes("GROUP BY day")) {
    return [
      {
        cnt: 50,
        day: "2026-12-15",
        event_type: "impression",
        variant_id: "variant-control",
      },
      {
        cnt: 4,
        day: "2026-12-15",
        event_type: "conversion",
        variant_id: "variant-control",
      },
      {
        cnt: 50,
        day: "2026-12-15",
        event_type: "impression",
        variant_id: "variant-v1",
      },
      {
        cnt: 6,
        day: "2026-12-15",
        event_type: "conversion",
        variant_id: "variant-v1",
      },
      {
        cnt: 100,
        day: "2026-12-16",
        event_type: "impression",
        variant_id: "variant-control",
      },
      {
        cnt: 10,
        day: "2026-12-16",
        event_type: "conversion",
        variant_id: "variant-control",
      },
      {
        cnt: 100,
        day: "2026-12-16",
        event_type: "impression",
        variant_id: "variant-v1",
      },
      {
        cnt: 15,
        day: "2026-12-16",
        event_type: "click",
        variant_id: "variant-v1",
      },
    ];
  }

  if (query.includes("GROUP BY event_type")) {
    return [
      { cnt: 2, event_type: "js_error" },
      { cnt: 1, event_type: "cls_spike" },
    ];
  }

  if (query.includes("FROM analytics_events")) {
    return [{ cnt: 300 }];
  }

  return [];
};

it.effect(
  "aggregates real daily conversion trend, telemetry counts, and accessible sites",
  () =>
    Effect.gen(function* dailyTrendAndTelemetry() {
      const mocked = mockEnvironment(false, {
        rowsForQuery: trendRowsForQuery,
      });

      const props = yield* loadLiveDashboardProps(mocked.env, SITE_HOST);
      const [first] = props.experiments;

      expect(props.sites).toStrictEqual([SITE_HOST, "second.example.net"]);
      expect(first?.jsErrors).toBe(2);
      expect(first?.clsSpikes).toBe(1);
      expect(first?.dailyTrend).toStrictEqual([
        { controlRate: 8, day: "2026-12-15", variantRate: 12 },
        { controlRate: 10, day: "2026-12-16", variantRate: 15 },
      ]);

      const emptyTrend = yield* loadLiveDashboardProps(
        mockEnvironment().env,
        SITE_HOST
      );

      expect(emptyTrend.experiments[0]?.dailyTrend).toBeUndefined();
      expect(emptyTrend.experiments[0]?.jsErrors).toBe(0);
      expect(emptyTrend.experiments[0]?.clsSpikes).toBe(0);
    })
);

const ownedDomainRowsForQuery = (query: string): readonly StatementRow[] => {
  if (query.includes("FROM domains")) {
    return [{ ...domainRow(false), owner_id: "user-owner" }];
  }

  return [];
};

it.effect(
  "launching an experiment inserts run, test, variants and purges kv",
  () =>
    Effect.gen(function* launchNewTest() {
      const recorder = kvRecorder();

      const mocked = mockEnvironment(false, {
        kv: recorder.kv,
        rowsForQuery: ownedDomainRowsForQuery,
      });

      const launched = yield* launchExperiment(
        mocked.env,
        {
          originalCopy: "Simple pricing",
          path: "/pricing",
          selector: "h1",
          siteHost: SITE_HOST,
          title: "Pricing hero",
          variantCopy: "Pricing that pays for itself",
        },
        { isAdmin: false, userId: "user-owner" }
      );

      expect(launched).toBe(true);
      expect(countOf(mocked.statements, "INSERT INTO test_runs")).toBe(1);
      expect(countOf(mocked.statements, "INSERT INTO tests")).toBe(1);
      expect(countOf(mocked.statements, "INSERT INTO variants")).toBe(2);
      expect(recorder.deleted).toStrictEqual([
        CACHED_SNAPSHOT_KEY,
        `alloc_candidates:v3:https://${SITE_HOST}`,
        `alloc_candidates:v3:https://${SITE_HOST}/pricing`,
      ]);

      const treatmentInsert = mocked.statements.find(
        (statement) =>
          statement.query.includes("INSERT INTO variants") &&
          statement.values.includes("v1")
      );

      expect(treatmentInsert?.values[5]).toContain(
        "Pricing that pays for itself"
      );
    })
);

it.effect("launching rejects empty fields and unauthorized viewers", () =>
  Effect.gen(function* rejectInvalidLaunch() {
    const mocked = mockEnvironment(false, {
      rowsForQuery: ownedDomainRowsForQuery,
    });

    const missingTitle = yield* launchExperiment(
      mocked.env,
      {
        originalCopy: "Old",
        path: "/",
        selector: "h1",
        siteHost: SITE_HOST,
        title: "   ",
        variantCopy: "New",
      },
      { isAdmin: false, userId: "user-owner" }
    );

    const wrongOwner = yield* launchExperiment(
      mocked.env,
      {
        originalCopy: "Old",
        path: "/",
        selector: "h1",
        siteHost: SITE_HOST,
        title: "Hero",
        variantCopy: "New",
      },
      { isAdmin: false, userId: "user-stranger" }
    );

    expect(missingTitle).toBe(false);
    expect(wrongOwner).toBe(false);
    expect(countOf(mocked.statements, "INSERT INTO")).toBe(0);
  })
);

const circuitBreakerRowsForQuery =
  (telemetry: readonly TelemetryCountRow[]) =>
  (query: string): readonly StatementRow[] => {
    if (query.includes("GROUP BY event_type")) {
      return telemetry;
    }

    return scheduledRowsForQuery(query);
  };

it.effect(
  "the scheduled evaluator trips safety_circuit_breaker on >= 5 js_error or cls_spike events",
  () =>
    Effect.gen(function* safetyCircuitBreaker() {
      const jsRecorder = kvRecorder();

      const jsMocked = mockEnvironment(false, {
        kv: jsRecorder.kv,
        rowsForQuery: circuitBreakerRowsForQuery([
          { cnt: 5, event_type: "js_error" },
        ]),
      });

      const jsChecked = yield* runScheduledEvaluation(jsMocked.env);

      const jsStop = jsMocked.statements.find((statement) =>
        statement.query.includes("stopped_reason = 'safety_circuit_breaker'")
      );

      expect(jsChecked).toBe(1);
      expect(jsStop?.query).toContain("status = 'stopped'");
      expect(jsStop?.query).toContain("emergency_stop = 1");
      expect(jsStop?.values).toStrictEqual([expect.any(Number), TEST_ID]);
      expect(
        countOf(jsMocked.statements, "UPDATE tests SET status = 'winner'")
      ).toBe(0);
      expect(jsRecorder.deleted).toHaveLength(2);

      const clsRecorder = kvRecorder();

      const clsMocked = mockEnvironment(false, {
        kv: clsRecorder.kv,
        rowsForQuery: circuitBreakerRowsForQuery([
          { cnt: 5, event_type: "cls_spike" },
        ]),
      });

      const clsChecked = yield* runScheduledEvaluation(clsMocked.env);

      const clsStop = clsMocked.statements.find((statement) =>
        statement.query.includes("stopped_reason = 'safety_circuit_breaker'")
      );

      expect(clsChecked).toBe(1);
      expect(clsStop?.values).toStrictEqual([expect.any(Number), TEST_ID]);
      expect(clsRecorder.deleted).toHaveLength(2);

      const belowThreshold = mockEnvironment(false, {
        rowsForQuery: circuitBreakerRowsForQuery([
          { cnt: 4, event_type: "js_error" },
          { cnt: 4, event_type: "cls_spike" },
        ]),
      });

      yield* runScheduledEvaluation(belowThreshold.env);

      expect(
        countOf(
          belowThreshold.statements,
          "stopped_reason = 'safety_circuit_breaker'"
        )
      ).toBe(0);
      expect(
        countOf(belowThreshold.statements, "UPDATE tests SET status = 'winner'")
      ).toBe(1);
    })
);
