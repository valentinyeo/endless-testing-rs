import { expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  checkFixedWindowRateLimit,
  evaluateEntitlement,
  evaluateSafetyConstitution,
  isAdminEmail,
  matchesEmailPattern,
  normalizeHost,
  parseCsvList,
} from "../src/domain.js";
import type { SafetyConstitutionInput } from "../src/domain.js";

const adminAllowlist = ["@admin.test", "boss+*@admin.test"];

const compedPatterns = ["@comped.test", "friend@partner.test"];

const unpaidStatus = Schema.NullOr(
  Schema.Literals(["canceled", "past_due", "unpaid", "incomplete", "paused"])
);

const cleanInput: SafetyConstitutionInput = {
  claimSafetyFlags: [
    { reason: "checked", severity: "warning", text: "faster", type: "claim" },
  ],
  claimsGrounded: true,
  clsDeltaMs: 0,
  consoleErrorCount: 0,
  mobileOverflowPx: 0,
};

it.prop(
  "unpaid, uncomped, non-admin accounts are always denied",
  { local: Schema.String, subscriptionStatus: unpaidStatus },
  ({ local, subscriptionStatus }) => {
    expect(
      evaluateEntitlement({
        adminAllowlist,
        compedPatterns,
        email: `${local}@other.test`,
        subscriptionStatus,
      })
    ).toStrictEqual({ allowed: false, reason: "unpaid" });
  },
  { arbitrary: { runs: 100 } }
);

it.prop(
  "paid status alone grants access when no pattern matches",
  {
    local: Schema.String,
    subscriptionStatus: Schema.Literals(["active", "trialing"]),
  },
  ({ local, subscriptionStatus }) => {
    const reasons = {
      active: "active_subscription",
      trialing: "trialing",
    } as const;

    expect(
      evaluateEntitlement({
        adminAllowlist: [],
        compedPatterns: [],
        email: `${local}@other.test`,
        subscriptionStatus,
      })
    ).toStrictEqual({ allowed: true, reason: reasons[subscriptionStatus] });
  }
);

it("admin and comped patterns outrank a missing subscription", () => {
  expect(
    evaluateEntitlement({
      adminAllowlist,
      compedPatterns,
      email: "Boss+ops@Admin.test",
      subscriptionStatus: null,
    })
  ).toStrictEqual({ allowed: true, reason: "admin" });

  expect(
    evaluateEntitlement({
      adminAllowlist,
      compedPatterns,
      email: " Friend@Partner.test ",
      subscriptionStatus: "canceled",
    })
  ).toStrictEqual({ allowed: true, reason: "comped" });
});

it.prop(
  "non-admin emails never pass an allowlist that names other domains",
  { local: Schema.String },
  ({ local }) => {
    const email = `${local}@other.test`;

    expect(isAdminEmail(email, [])).toBe(false);
    expect(isAdminEmail(email, adminAllowlist)).toBe(false);
  },
  { arbitrary: { runs: 100 } }
);

it("an empty email never matches any pattern", () => {
  expect(matchesEmailPattern("", "")).toBe(false);
  expect(isAdminEmail("", ["@admin.test"])).toBe(false);
});

it("plus wildcard patterns need the exact domain and the plus prefix", () => {
  const pattern = "boss+*@admin.test";

  expect(matchesEmailPattern("boss+a@admin.test", pattern)).toBe(true);
  expect(matchesEmailPattern("boss@admin.test", pattern)).toBe(false);
  expect(matchesEmailPattern("boss+a@sub.admin.test", pattern)).toBe(false);
});

it("parses comma separated allowlists into lowercase entries", () => {
  expect(parseCsvList(" A@x.test, ,@Y.test,")).toStrictEqual([
    "a@x.test",
    "@y.test",
  ]);
});

it.prop(
  "any single failed safety condition fails the whole constitution",
  {
    breakage: Schema.Literals([
      "ungrounded-claim",
      "blocking-safety-flag",
      "mobile-overflow",
      "console-error",
      "cls-regression",
    ]),
    magnitude: Schema.Int.check(Schema.isBetween({ maximum: 500, minimum: 1 })),
  },
  ({ breakage, magnitude }) => {
    const broken: SafetyConstitutionInput = {
      "blocking-safety-flag": {
        ...cleanInput,
        claimSafetyFlags: [
          {
            reason: "r",
            severity: "blocking" as const,
            text: "t",
            type: "claim",
          },
        ],
      },
      "cls-regression": { ...cleanInput, clsDeltaMs: magnitude },
      "console-error": { ...cleanInput, consoleErrorCount: magnitude },
      "mobile-overflow": { ...cleanInput, mobileOverflowPx: magnitude },
      "ungrounded-claim": { ...cleanInput, claimsGrounded: false },
    }[breakage];

    expect(evaluateSafetyConstitution(broken)).toStrictEqual({
      passed: false,
      violations: [breakage],
    });
  }
);

it("the constitution passes only when all five conditions hold", () => {
  expect(evaluateSafetyConstitution(cleanInput)).toStrictEqual({
    passed: true,
    violations: [],
  });
});

it.prop(
  "normalizeHost is idempotent",
  { raw: Schema.String },
  ({ raw }) => {
    expect(normalizeHost(normalizeHost(raw))).toBe(normalizeHost(raw));
  },
  { arbitrary: { runs: 500 } }
);

it("normalizeHost strips protocol, path, port, case, and trailing dot", () => {
  expect(normalizeHost("  HTTPS://Shop.Example.COM:8443/a/b?q=1#top ")).toBe(
    "shop.example.com"
  );
  expect(normalizeHost("http://example.com.")).toBe("example.com");
  expect(normalizeHost("example.com")).toBe("example.com");
});

it.prop(
  "a fixed window never allows more than its limit",
  {
    attempts: Schema.Int.check(Schema.isBetween({ maximum: 80, minimum: 1 })),
    limit: Schema.Int.check(Schema.isBetween({ maximum: 20, minimum: 0 })),
    offset: Schema.Int.check(Schema.isBetween({ maximum: 99, minimum: 0 })),
    windowStartMs: Schema.Int.check(
      Schema.isBetween({ maximum: 10_000, minimum: 0 })
    ),
  },
  ({ attempts, limit, offset, windowStartMs }) => {
    const windowMs = 100;
    let count = 0;
    let allowedCalls = 0;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const decision = checkFixedWindowRateLimit(
        count,
        windowStartMs,
        windowStartMs + offset,
        windowMs,
        limit
      );

      if (decision.allowed) {
        count += 1;
        allowedCalls += 1;
      }

      expect(decision.resetAtMs).toBe(windowStartMs + windowMs);
    }

    expect(allowedCalls).toBe(Math.min(attempts, limit));
  }
);

it("the window resets once nowMs reaches windowStartMs + windowMs", () => {
  const denied = checkFixedWindowRateLimit(3, 1000, 1099, 100, 3);

  expect(denied).toStrictEqual({
    allowed: false,
    remaining: 0,
    resetAtMs: 1100,
  });

  expect(checkFixedWindowRateLimit(3, 1000, 1100, 100, 3)).toStrictEqual({
    allowed: true,
    remaining: 2,
    resetAtMs: 1200,
  });
});
