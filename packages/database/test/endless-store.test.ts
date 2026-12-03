import { fileURLToPath } from "node:url";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/sql-js";
import { Effect, FileSystem, Option } from "effect";
import initSqlJs from "sql.js";

import { makeSqliteEndlessStore } from "../src/endless-store.js";
import type { EndlessStoreService } from "../src/endless-store.js";

const withStore = <A, E>(
  use: (store: EndlessStoreService) => Effect.Effect<A, E>
) =>
  Effect.scoped(
    Effect.gen(function* withMigratedStore() {
      const fileSystem = yield* FileSystem.FileSystem;
      const SQL = yield* Effect.promise(() => initSqlJs());

      const database = yield* Effect.acquireRelease(
        Effect.sync(() => new SQL.Database()),
        (connection) =>
          Effect.sync(() => {
            connection.close();
          })
      );

      const initMigration = yield* fileSystem.readFileString(
        fileURLToPath(
          new URL(
            "../migrations/d1/20260923161848_init/migration.sql",
            import.meta.url
          )
        )
      );

      const endlessMigration = yield* fileSystem.readFileString(
        fileURLToPath(
          new URL(
            "../migrations/d1/20261203000000_endless_testing/migration.sql",
            import.meta.url
          )
        )
      );

      yield* Effect.sync(() => database.exec(initMigration));

      yield* Effect.sync(() => database.exec(endlessMigration));

      return yield* use(makeSqliteEndlessStore(drizzle(database)));
    })
  ).pipe(Effect.provide(NodeServices.layer));

const seedRun = (
  store: EndlessStoreService,
  host: string,
  suffix: string,
  testStatus: string
) =>
  Effect.gen(function* seed() {
    const domain = yield* store.upsertDomain({
      host,
      id: `domain-${suffix}`,
      name: null,
      nowMs: 1,
      ownerId: null,
    });

    yield* store.createTestRun({
      domainId: domain.id,
      humanId: `run-${suffix}`,
      id: `run-${suffix}`,
      name: "Run",
      nowMs: 1,
      runShortCode: suffix,
      seq: 1,
      status: "running",
      url: `https://${host}/`,
    });

    yield* store.createTest({
      hypothesis: null,
      id: `test-${suffix}`,
      name: "Test",
      nowMs: 1,
      runId: `run-${suffix}`,
      seqWithinRun: 1,
      status: testStatus,
      trafficPercent: 100,
    });

    return domain;
  });

it.effect("creates a domain once and finds it by normalized host", () =>
  withStore((store) =>
    Effect.gen(function* testDomains() {
      const created = yield* store.upsertDomain({
        host: "HTTPS://Shop.Example.com:443/path",
        id: "domain-a",
        name: "Shop",
        nowMs: 10,
        ownerId: "user-1",
      });

      const again = yield* store.upsertDomain({
        host: "shop.example.com",
        id: "domain-b",
        name: null,
        nowMs: 20,
        ownerId: null,
      });

      const found = yield* store.findDomainByHost("shop.example.com.");
      const missing = yield* store.findDomainByHost("other.example.com");

      expect(created.host).toBe("shop.example.com");
      expect(again.id).toBe("domain-a");
      expect(found.pipe(Option.map((domain) => domain.id))).toStrictEqual(
        Option.some("domain-a")
      );
      expect(Option.isNone(missing)).toBe(true);
    })
  )
);

it.effect("the kill switch stops only that domain's active tests", () =>
  withStore((store) =>
    Effect.gen(function* testKillSwitch() {
      yield* seedRun(store, "one.example.com", "one", "running");
      yield* seedRun(store, "two.example.com", "two", "running");

      const result = yield* store.activateKillSwitch(
        "domain-one",
        "admin-user",
        "claim review",
        99
      );

      const stopped = yield* store.findTest("test-one");
      const untouched = yield* store.findTest("test-two");
      const flagged = yield* store.findDomainByHost("one.example.com");
      const other = yield* store.findDomainByHost("two.example.com");

      expect(result.stoppedTestIds).toStrictEqual(["test-one"]);
      expect(stopped.pipe(Option.map((test) => test.status))).toStrictEqual(
        Option.some("stopped")
      );
      expect(
        stopped.pipe(Option.map((test) => test.emergencyStop))
      ).toStrictEqual(Option.some(true));
      expect(untouched.pipe(Option.map((test) => test.status))).toStrictEqual(
        Option.some("running")
      );
      expect(
        flagged.pipe(Option.map((domain) => domain.killSwitchActive))
      ).toStrictEqual(Option.some(true));
      expect(
        other.pipe(Option.map((domain) => domain.killSwitchActive))
      ).toStrictEqual(Option.some(false));
    })
  )
);

it.effect("the kill switch leaves finished tests alone", () =>
  withStore((store) =>
    Effect.gen(function* testFinishedTests() {
      yield* seedRun(store, "done.example.com", "done", "completed");

      const result = yield* store.activateKillSwitch(
        "domain-done",
        "admin-user",
        "precaution",
        5
      );

      expect(result.stoppedTestIds).toStrictEqual([]);
    })
  )
);

it.effect("api tokens verify only while active with the right hash", () =>
  withStore((store) =>
    Effect.gen(function* testTokens() {
      yield* store.createApiToken({
        id: "token-1",
        nowMs: 1,
        tokenHash: "hash-1",
        tokenPrefix: "et_abc",
        userId: "user-1",
      });

      const valid = yield* store.verifyApiToken("et_abc", "hash-1");
      const wrongHash = yield* store.verifyApiToken("et_abc", "hash-2");
      const unknown = yield* store.verifyApiToken("et_zzz", "hash-1");

      yield* store.revokeApiToken("et_abc", 50);

      const revoked = yield* store.verifyApiToken("et_abc", "hash-1");

      expect(Option.isSome(valid)).toBe(true);
      expect(Option.isNone(wrongHash)).toBe(true);
      expect(Option.isNone(unknown)).toBe(true);
      expect(Option.isNone(revoked)).toBe(true);
    })
  )
);

it.effect("rate limits allow the limit, then reset after a window", () =>
  withStore((store) =>
    Effect.gen(function* testRateLimit() {
      const first = yield* store.consumeRateLimit("ip-1", 3, 1000, 5000);
      const second = yield* store.consumeRateLimit("ip-1", 3, 1000, 5100);
      const third = yield* store.consumeRateLimit("ip-1", 3, 1000, 5200);
      const fourth = yield* store.consumeRateLimit("ip-1", 3, 1000, 5300);
      const otherKey = yield* store.consumeRateLimit("ip-2", 3, 1000, 5300);
      const afterWindow = yield* store.consumeRateLimit("ip-1", 3, 1000, 6000);

      const decisions = [first, second, third, fourth].map(
        (call) => call.allowed
      );

      expect(decisions).toStrictEqual([true, true, true, false]);
      expect(third.remaining).toBe(0);
      expect(fourth.resetAtMs).toBe(6000);
      expect(otherKey.allowed).toBe(true);
      expect(afterWindow).toStrictEqual({
        allowed: true,
        remaining: 2,
        resetAtMs: 7000,
      });
    })
  )
);

it.effect("variant counters persist every increment", () =>
  withStore((store) =>
    Effect.gen(function* testCounters() {
      yield* seedRun(store, "count.example.com", "count", "running");

      yield* store.createVariant({
        id: "variant-1",
        isControl: true,
        key: "control",
        name: "Control",
        nowMs: 1,
        status: "running",
        testId: "test-count",
        weight: 50,
      });

      for (const kind of [
        "impression",
        "impression",
        "impression",
        "conversion",
      ] as const) {
        yield* store.recordVariantMetric("variant-1", kind);
      }

      const [variant] = yield* store.listVariantsByTest("test-count");

      expect(variant?.impressions).toBe(3);
      expect(variant?.conversions).toBe(1);
    })
  )
);
