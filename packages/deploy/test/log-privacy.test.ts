import { inspect } from "node:util";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Logger } from "effect";

import { ReceiptStore } from "../src/receipt-store.js";

const secret = "planted-log-credential-829b";

const capture = (messages: unknown[]) =>
  Logger.make(({ message }) => {
    messages.push(
      inspect(message, { depth: null, customInspect: false, showHidden: true })
    );
  });

const check = {
  check: secret,
  counts: { [secret]: -1 },
  observedAt: 0,
  reason: secret,
  control: 0,
  exitCode: 1,
  outcome: "failed" as const,
  status: "red" as const,
};

const apply = {
  versionReadbacks: [check],
  appliedAt: 0,
  notUpdated: [],
  outcome: "applied" as const,
  retainedOrphans: [],
  updated: [],
  versions: {},
};

const rollback = {
  checks: [check],
  completed: [],
  observedAt: 0,
  operation: "rollback" as const,
  outcome: "failed" as const,
  profile: secret,
  source: { path: "apply.json", profile: secret, receipt: apply },
  targets: {},
  versions: {},
};

it.layer(NodeServices.layer)("deploy log boundaries", (test) => {
  const sites = [
    {
      name: "apply receipt encoding",
      run: (store: ReceiptStore["Service"]) => store.saveApply(secret, apply),
    },
    {
      name: "rollback receipt encoding",
      run: (store: ReceiptStore["Service"]) => store.saveRollback(rollback),
    },
    {
      name: "verdict encoding",
      run: (store: ReceiptStore["Service"]) =>
        store.saveVerdict(secret, {
          checks: [],
          keys: [],
          outcome: "failed",
          rows: [],
          step: secret,
          receipt: { ...apply, profile: secret },
        }),
    },
    {
      name: "watch receipt encoding",
      run: (store: ReceiptStore["Service"]) =>
        store.saveWatch({
          operation: "post-deploy-watch",
          outcome: "rollback-failed",
          profile: secret,
          reason: secret,
          rollback,
        }),
    },
    {
      name: "receipt write",
      run: (store: ReceiptStore["Service"]) =>
        store.saveApply(secret, { ...apply, versionReadbacks: [] }),
    },
  ];

  for (const site of sites) {
    test.effect(`${site.name} logs only safe diagnostics`, () =>
      Effect.gen(function* loggedFailure() {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped();
        const blocked = `${directory}/not-a-directory`;
        yield* fs.writeFileString(blocked, "fixture");

        const store = yield* ReceiptStore.pipe(
          Effect.provide(ReceiptStore.layer(blocked))
        );

        const messages: unknown[] = [];

        const failure = yield* site
          .run(store)
          .pipe(Effect.flip, Effect.provide(Logger.layer([capture(messages)])));

        expect(failure._tag).toBe("DeployStepError");
        expect(messages).toHaveLength(1);
        expect(JSON.stringify(messages)).not.toContain(secret);
        expect(JSON.stringify(messages)).toContain("reason");
      })
    );
  }
});
