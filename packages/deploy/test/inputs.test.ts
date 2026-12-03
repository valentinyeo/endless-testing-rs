import { expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Schema } from "effect";

import { validateDeployInputs } from "../src/inputs.js";

const keys = ["ALCHEMY_PROFILE", "EXAMPLE_REQUIRED_TOKEN"];

const schema = keys
  .map((key) => `# @required=forEnv(production)\n${key}=\n`)
  .join("\n");

const values = {
  ALCHEMY_PROFILE: "test-profile",
  EXAMPLE_REQUIRED_TOKEN: "test-secret",
};

it.effect.prop(
  "missing production inputs name only their keys before planning",
  { missing: Schema.Literals(keys) },
  ({ missing }) =>
    Effect.gen(function* test() {
      const env = Object.fromEntries(
        Object.entries(values).filter(([key]) => key !== missing)
      );

      const failure = yield* validateDeployInputs(schema).pipe(
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({ env })
        ),
        Effect.flip
      );

      expect(failure.keys).toStrictEqual([missing]);
      expect(JSON.stringify(failure)).not.toContain("test-secret");
    }),
  { arbitrary: { runs: 100 } }
);

it.effect("complete production inputs return the required key set", () =>
  Effect.gen(function* test() {
    const found = yield* validateDeployInputs(schema).pipe(
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromEnv({ env: values })
      )
    );

    expect(found).toStrictEqual(keys);
  })
);
