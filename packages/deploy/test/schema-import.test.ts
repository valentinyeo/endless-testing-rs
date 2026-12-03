import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Config, Effect, FileSystem, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { requiredProdKeys } from "../src/inputs.js";

const repository = new URL("../../../", import.meta.url).pathname;

const ResolvedSchema = Schema.Struct({
  config: Schema.Record(
    Schema.String,
    Schema.Struct({ value: Schema.optional(Schema.Unknown) })
  ),
});

it.layer(NodeServices.layer)((test) => {
  test.effect(
    "the schema supplies no value for a key production must set",
    () =>
      Effect.gen(function* schemaLeavesRequiredKeysEmpty() {
        const fileSystem = yield* FileSystem.FileSystem;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const searchPath = yield* Config.String("PATH");
        const home = yield* Config.String("HOME");

        const handle = yield* spawner.spawn(
          ChildProcess.make(
            "pnpm",
            [
              "exec",
              "varlock",
              "load",
              "--path",
              ".env.schema",
              "--format",
              "json-full",
              "--compact",
            ],
            {
              cwd: repository,
              env: { APP_ENV: "production", HOME: home, PATH: searchPath },
            }
          )
        );

        const output = yield* Stream.mkString(Stream.decodeText(handle.stdout));
        yield* handle.exitCode;

        const resolved = yield* Schema.decodeEffect(
          Schema.fromJsonString(ResolvedSchema)
        )(output);

        const required = requiredProdKeys(
          yield* fileSystem.readFileString(`${repository}.env.schema`)
        );

        expect(required.length).toBeGreaterThan(0);
        expect(
          required.filter((key) => resolved.config[key]?.value !== undefined)
        ).toStrictEqual([]);
      }),
    { timeout: 60_000 }
  );

  test.effect(
    "the schema declares every production key and no live secret",
    () =>
      Effect.gen(function* schemaDeclaresProductionKeys() {
        const fileSystem = yield* FileSystem.FileSystem;

        const schema = yield* fileSystem.readFileString(
          `${repository}.env.schema`
        );

        expect(requiredProdKeys(schema).toSorted()).toStrictEqual([
          "ALCHEMY_PROFILE",
          "ANTHROPIC_API_KEY",
          "BETTER_AUTH_SECRET",
          "RESEND_API_KEY",
          "RESEND_FROM_EMAIL",
          "STRIPE_SECRET_KEY",
          "STRIPE_WEBHOOK_SECRET",
        ]);
        expect(
          ["@gmail.com", "sk_live_", "whsec_", "sk-ant-", "=re_"].filter(
            (token) => schema.includes(token)
          )
        ).toStrictEqual([]);
      })
  );
});
