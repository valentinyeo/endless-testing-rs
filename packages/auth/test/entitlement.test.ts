import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  AdminRequired,
  EntitlementDenied,
  assertAdmin,
  assertEntitled,
} from "../src/entitlement.js";

const config = {
  adminAllowlist: ["@admin.test", "boss+*@admin.test"],
  compedPatterns: ["@comped.test"],
};

const unpaidStatus = Schema.NullOr(
  Schema.Literals(["canceled", "past_due", "unpaid", "incomplete", "paused"])
);

it.effect.prop(
  "unpaid, uncomped, non-admin users always fail with EntitlementDenied",
  { local: Schema.String, subscriptionStatus: unpaidStatus },
  ({ local, subscriptionStatus }) =>
    Effect.gen(function* testDenied() {
      const failure = yield* assertEntitled(config, {
        email: `${local}@other.test`,
        subscriptionStatus,
      }).pipe(Effect.flip);

      expect(failure).toBeInstanceOf(EntitlementDenied);
    }),
  { arbitrary: { runs: 100 } }
);

it.effect.prop(
  "non-admin users always fail with AdminRequired, even with odd casing",
  { local: Schema.String },
  ({ local }) =>
    Effect.gen(function* testNotAdmin() {
      const email = `${local}@Other.TEST`;

      const withList = yield* assertAdmin(config, email).pipe(Effect.flip);

      const emptyList = yield* assertAdmin(
        { adminAllowlist: [], compedPatterns: [] },
        email
      ).pipe(Effect.flip);

      expect(withList).toBeInstanceOf(AdminRequired);
      expect(emptyList).toBeInstanceOf(AdminRequired);
    }),
  { arbitrary: { runs: 100 } }
);

it.effect.prop(
  "active and trialing subscribers are entitled",
  {
    local: Schema.String,
    subscriptionStatus: Schema.Literals(["active", "trialing"]),
  },
  ({ local, subscriptionStatus }) =>
    assertEntitled(config, { email: `${local}@other.test`, subscriptionStatus })
);

it.effect("comped and admin emails are entitled without a subscription", () =>
  Effect.gen(function* testPatterns() {
    yield* assertEntitled(config, {
      email: "Guest@Comped.test",
      subscriptionStatus: null,
    });

    yield* assertEntitled(config, {
      email: "boss+ops@admin.test",
      subscriptionStatus: "canceled",
    });

    yield* assertAdmin(config, " Anyone@ADMIN.test ");
  })
);

it.effect("a comped email is not an admin", () =>
  Effect.gen(function* testCompedNotAdmin() {
    const failure = yield* assertAdmin(config, "guest@comped.test").pipe(
      Effect.flip
    );

    expect(failure._tag).toBe("AdminRequired");
  })
);
