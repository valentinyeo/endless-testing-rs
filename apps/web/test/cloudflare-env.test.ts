import { expect, it } from "@effect/vitest";
import { allocateFromSnapshot } from "@endless-testing/core/allocations";
import type {
  AllocationCandidateSnapshot,
  EventIngest,
} from "@endless-testing/core/allocations";
import { Effect } from "effect";

import {
  createCloudflareEdgeApiDeps,
  loadLiveDashboardProps,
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

interface RecordedStatement {
  readonly query: string;
  readonly values: readonly unknown[];
}

interface MockEnvironment {
  readonly analytics: CloudflareAnalyticsDataPoint[];
  readonly env: CloudflareWorkerEnv;
  readonly statements: RecordedStatement[];
}

type StatementRow = DomainRow | TestRunRow | TestRow | VariantRow | CountRow;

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

const mockEnvironment = (killSwitchActive = false): MockEnvironment => {
  const analytics: CloudflareAnalyticsDataPoint[] = [];
  const statements: RecordedStatement[] = [];

  const database: CloudflareD1Database = {
    prepare: (query) =>
      statementOf(
        query,
        [],
        rowsForQuery(query, killSwitchActive),
        statements
      ),
  };

  const engine = {
    writeDataPoint: (point: CloudflareAnalyticsDataPoint): void => {
      analytics.push(point);
    },
  };

  return {
    analytics,
    env: { AB_EVENTS_WAE: engine, DB: database },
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
      "SELECT id, host, name, kill_switch_active FROM domains"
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
    expect(props.experiments.map((experiment) => experiment.id)).toStrictEqual(
      [TEST_ID]
    );
    expect(props.weeklyVisitors).toBe(220);

    const fallback = yield* loadLiveDashboardProps(null, null);

    expect(fallback).toStrictEqual(dashboardProps);
  })
);
