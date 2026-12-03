import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { Context, Effect, Option, Schema } from "effect";

import {
  accountApiTokens,
  domains,
  requestRates,
  testRuns,
  tests,
  variants,
} from "./schema/endless.js";

export type DomainRecord = typeof domains.$inferSelect;

export type TestRunRecord = typeof testRuns.$inferSelect;

export type TestRecord = typeof tests.$inferSelect;

export type VariantRecord = typeof variants.$inferSelect;

export type ApiTokenRecord = typeof accountApiTokens.$inferSelect;

export class EndlessStoreError extends Schema.TaggedError<
  EndlessStoreError,
  { readonly brand: unique symbol }
>()("EndlessStoreError", {
  cause: Schema.Defect(),
  operation: Schema.NonEmptyString,
}) {}

export interface UpsertDomainInput {
  readonly host: string;
  readonly id: string;
  readonly name: string | null;
  readonly nowMs: number;
  readonly ownerId: string | null;
}

export interface CreateTestRunInput {
  readonly domainId: string;
  readonly humanId: string;
  readonly id: string;
  readonly name: string;
  readonly nowMs: number;
  readonly runShortCode: string;
  readonly seq: number;
  readonly status: string;
  readonly url: string;
}

export interface CreateTestInput {
  readonly hypothesis: string | null;
  readonly id: string;
  readonly name: string;
  readonly nowMs: number;
  readonly runId: string;
  readonly seqWithinRun: number;
  readonly status: string;
  readonly trafficPercent: number;
}

export interface CreateVariantInput {
  readonly id: string;
  readonly isControl: boolean;
  readonly key: string;
  readonly name: string;
  readonly nowMs: number;
  readonly status: string;
  readonly testId: string;
  readonly weight: number;
}

export interface CreateApiTokenInput {
  readonly id: string;
  readonly nowMs: number;
  readonly tokenHash: string;
  readonly tokenPrefix: string;
  readonly userId: string;
}

export interface KillSwitchResult {
  readonly stoppedTestIds: readonly string[];
}

export interface RateLimitOutcome {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly resetAtMs: number;
}

export type VariantMetricKind = "conversion" | "impression";

export interface EndlessStoreShape {
  readonly upsertDomain: (
    input: UpsertDomainInput
  ) => Effect.Effect<DomainRecord, EndlessStoreError>;
  readonly findDomainByHost: (
    host: string
  ) => Effect.Effect<Option.Option<DomainRecord>, EndlessStoreError>;
  readonly activateKillSwitch: (
    domainId: string,
    actor: string,
    reason: string,
    nowMs: number
  ) => Effect.Effect<KillSwitchResult, EndlessStoreError>;
  readonly createTestRun: (
    input: CreateTestRunInput
  ) => Effect.Effect<TestRunRecord, EndlessStoreError>;
  readonly createTest: (
    input: CreateTestInput
  ) => Effect.Effect<TestRecord, EndlessStoreError>;
  readonly findTest: (
    testId: string
  ) => Effect.Effect<Option.Option<TestRecord>, EndlessStoreError>;
  readonly createVariant: (
    input: CreateVariantInput
  ) => Effect.Effect<VariantRecord, EndlessStoreError>;
  readonly listVariantsByTest: (
    testId: string
  ) => Effect.Effect<readonly VariantRecord[], EndlessStoreError>;
  readonly recordVariantMetric: (
    variantId: string,
    kind: VariantMetricKind
  ) => Effect.Effect<void, EndlessStoreError>;
  readonly createApiToken: (
    input: CreateApiTokenInput
  ) => Effect.Effect<ApiTokenRecord, EndlessStoreError>;
  readonly verifyApiToken: (
    tokenPrefix: string,
    tokenHash: string
  ) => Effect.Effect<Option.Option<ApiTokenRecord>, EndlessStoreError>;
  readonly revokeApiToken: (
    tokenPrefix: string,
    nowMs: number
  ) => Effect.Effect<void, EndlessStoreError>;
  readonly consumeRateLimit: (
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number
  ) => Effect.Effect<RateLimitOutcome, EndlessStoreError>;
}

export class EndlessStore extends Context.Service<
  EndlessStore,
  EndlessStoreShape
>()("@endless-testing/database/EndlessStore") {}

const normalizeHostOnce = (raw: string): string => {
  const withoutProtocol = raw
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/)+/u, "");

  const [authority = ""] = withoutProtocol.split(/[/?#]/u);

  return authority.replace(/(?::\d*)+$/u, "").replace(/\.+$/u, "");
};

const normalizeStoredHost = (raw: string): string => {
  const next = normalizeHostOnce(raw);

  return next === raw ? raw : normalizeStoredHost(next);
};

const attempt = <A>(operation: string, query: () => PromiseLike<A>) =>
  Effect.tryPromise({
    catch: (cause) => new EndlessStoreError({ cause, operation }),
    try: query,
  });

const requireRow = <A>(operation: string, rows: readonly A[]) => {
  const [row] = rows;

  return row === undefined
    ? Effect.fail(
        new EndlessStoreError({
          cause: new Error("Expected one row and found none"),
          operation,
        })
      )
    : Effect.succeed(row);
};

const optionalRow = <A>(rows: readonly A[]): Option.Option<A> => {
  const [row] = rows;

  return row === undefined ? Option.none() : Option.some(row);
};

const stoppableStatuses = ["running", "building", "paused"];

export const makeSqliteEndlessStore = <
  TKind extends "async" | "sync",
  TRunResult,
>(
  db: BaseSQLiteDatabase<TKind, TRunResult>
): EndlessStoreShape => ({
  activateKillSwitch: Effect.fn("EndlessStore.activateKillSwitch")(
    function* activateKillSwitch(
      domainId: string,
      actor: string,
      reason: string,
      nowMs: number
    ) {
      const flipped = yield* attempt("activateKillSwitch", () =>
        db
          .update(domains)
          .set({
            killSwitchActivatedAt: nowMs,
            killSwitchActivatedBy: actor,
            killSwitchActive: true,
            updatedAt: nowMs,
          })
          .where(eq(domains.id, domainId))
          .returning({ id: domains.id })
      );

      yield* requireRow("activateKillSwitch", flipped);

      const stopped = yield* attempt("activateKillSwitch", () =>
        db
          .update(tests)
          .set({
            emergencyStop: true,
            status: "stopped",
            stoppedReason: reason,
            updatedAt: nowMs,
          })
          .where(
            and(
              inArray(tests.status, stoppableStatuses),
              inArray(
                tests.runId,
                db
                  .select({ id: testRuns.id })
                  .from(testRuns)
                  .where(eq(testRuns.domainId, domainId))
              )
            )
          )
          .returning({ id: tests.id })
      );

      return { stoppedTestIds: stopped.map((row) => row.id) };
    }
  ),
  consumeRateLimit: Effect.fn("EndlessStore.consumeRateLimit")(
    function* consumeRateLimit(
      key: string,
      limit: number,
      windowMs: number,
      nowMs: number
    ) {
      const rows = yield* attempt("consumeRateLimit", () =>
        db.select().from(requestRates).where(eq(requestRates.key, key)).limit(1)
      );

      const [existing] = rows;
      const currentCount = existing?.count ?? 0;
      const windowStart = existing?.windowStart ?? Number.NEGATIVE_INFINITY;
      const isFresh = nowMs - windowStart >= windowMs;
      const allowed = isFresh ? limit >= 1 : currentCount < limit;
      const nextCount = isFresh ? 1 : currentCount + (allowed ? 1 : 0);
      const nextStart = isFresh ? nowMs : windowStart;

      yield* attempt("consumeRateLimit", () =>
        db
          .insert(requestRates)
          .values({ count: nextCount, key, windowStart: nextStart })
          .onConflictDoUpdate({
            set: { count: nextCount, windowStart: nextStart },
            target: requestRates.key,
          })
      );

      return {
        allowed,
        remaining: Math.max(0, limit - nextCount),
        resetAtMs: nextStart + windowMs,
      };
    }
  ),
  createApiToken: Effect.fn("EndlessStore.createApiToken")(
    function* createApiToken(input: CreateApiTokenInput) {
      const rows = yield* attempt("createApiToken", () =>
        db
          .insert(accountApiTokens)
          .values({
            createdAt: input.nowMs,
            id: input.id,
            tokenHash: input.tokenHash,
            tokenPrefix: input.tokenPrefix,
            userId: input.userId,
          })
          .returning()
      );

      return yield* requireRow("createApiToken", rows);
    }
  ),
  createTest: Effect.fn("EndlessStore.createTest")(function* createTest(
    input: CreateTestInput
  ) {
    const rows = yield* attempt("createTest", () =>
      db
        .insert(tests)
        .values({
          createdAt: input.nowMs,
          hypothesis: input.hypothesis,
          id: input.id,
          name: input.name,
          runId: input.runId,
          seqWithinRun: input.seqWithinRun,
          status: input.status,
          trafficPercent: input.trafficPercent,
          updatedAt: input.nowMs,
        })
        .returning()
    );

    return yield* requireRow("createTest", rows);
  }),
  createTestRun: Effect.fn("EndlessStore.createTestRun")(
    function* createTestRun(input: CreateTestRunInput) {
      const rows = yield* attempt("createTestRun", () =>
        db
          .insert(testRuns)
          .values({
            createdAt: input.nowMs,
            domainId: input.domainId,
            humanId: input.humanId,
            id: input.id,
            name: input.name,
            runShortCode: input.runShortCode,
            seq: input.seq,
            status: input.status,
            updatedAt: input.nowMs,
            url: input.url,
          })
          .returning()
      );

      return yield* requireRow("createTestRun", rows);
    }
  ),
  createVariant: Effect.fn("EndlessStore.createVariant")(
    function* createVariant(input: CreateVariantInput) {
      const rows = yield* attempt("createVariant", () =>
        db
          .insert(variants)
          .values({
            createdAt: input.nowMs,
            id: input.id,
            isControl: input.isControl,
            key: input.key,
            name: input.name,
            status: input.status,
            testId: input.testId,
            updatedAt: input.nowMs,
            weight: input.weight,
          })
          .returning()
      );

      return yield* requireRow("createVariant", rows);
    }
  ),
  findDomainByHost: Effect.fn("EndlessStore.findDomainByHost")(
    function* findDomainByHost(host: string) {
      const rows = yield* attempt("findDomainByHost", () =>
        db
          .select()
          .from(domains)
          .where(eq(domains.host, normalizeStoredHost(host)))
          .limit(1)
      );

      return optionalRow(rows);
    }
  ),
  findTest: Effect.fn("EndlessStore.findTest")(function* findTest(
    testId: string
  ) {
    const rows = yield* attempt("findTest", () =>
      db.select().from(tests).where(eq(tests.id, testId)).limit(1)
    );

    return optionalRow(rows);
  }),
  listVariantsByTest: Effect.fn("EndlessStore.listVariantsByTest")(
    function* listVariantsByTest(testId: string) {
      return yield* attempt("listVariantsByTest", () =>
        db
          .select()
          .from(variants)
          .where(eq(variants.testId, testId))
          .orderBy(asc(variants.createdAt), asc(variants.id))
      );
    }
  ),
  recordVariantMetric: Effect.fn("EndlessStore.recordVariantMetric")(
    function* recordVariantMetric(
      variantId: string,
      kind: VariantMetricKind
    ) {
      const increment =
        kind === "impression"
          ? { impressions: sql`${variants.impressions} + 1` }
          : { conversions: sql`${variants.conversions} + 1` };

      yield* attempt("recordVariantMetric", () =>
        db.update(variants).set(increment).where(eq(variants.id, variantId))
      );
    }
  ),
  revokeApiToken: Effect.fn("EndlessStore.revokeApiToken")(
    function* revokeApiToken(tokenPrefix: string, nowMs: number) {
      yield* attempt("revokeApiToken", () =>
        db
          .update(accountApiTokens)
          .set({ revokedAt: nowMs })
          .where(
            and(
              eq(accountApiTokens.tokenPrefix, tokenPrefix),
              isNull(accountApiTokens.revokedAt)
            )
          )
      );
    }
  ),
  upsertDomain: Effect.fn("EndlessStore.upsertDomain")(
    function* upsertDomain(input: UpsertDomainInput) {
      const host = normalizeStoredHost(input.host);

      yield* attempt("upsertDomain", () =>
        db
          .insert(domains)
          .values({
            createdAt: input.nowMs,
            host,
            id: input.id,
            name: input.name,
            ownerId: input.ownerId,
            updatedAt: input.nowMs,
          })
          .onConflictDoNothing({ target: domains.host })
      );

      const rows = yield* attempt("upsertDomain", () =>
        db.select().from(domains).where(eq(domains.host, host)).limit(1)
      );

      return yield* requireRow("upsertDomain", rows);
    }
  ),
  verifyApiToken: Effect.fn("EndlessStore.verifyApiToken")(
    function* verifyApiToken(tokenPrefix: string, tokenHash: string) {
      const rows = yield* attempt("verifyApiToken", () =>
        db
          .select()
          .from(accountApiTokens)
          .where(eq(accountApiTokens.tokenPrefix, tokenPrefix))
          .limit(1)
      );

      return optionalRow(rows).pipe(
        Option.filter(
          (token) => token.revokedAt === null && token.tokenHash === tokenHash
        )
      );
    }
  ),
});
