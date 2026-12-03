import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  PLAN,
  PlanSchema,
  annualSavingsUsd,
  describePlan,
} from "../src/plan.js";

it.effect("PLAN decodes through its own schema", () =>
  Effect.gen(function* decodesPlan() {
    const decoded = yield* Schema.decodeUnknownEffect(PlanSchema)(PLAN);
    expect(decoded).toEqual(PLAN);
  })
);

it.effect("annual price is twelve times the discounted monthly price", () =>
  Effect.sync(() => {
    expect(PLAN.annualMonthlyUsd * 12).toBe(PLAN.annualBilledUsd);
  })
);

it.effect("annual billing saves money against paying monthly", () =>
  Effect.sync(() => {
    expect(annualSavingsUsd(PLAN)).toBe(600);
    expect(PLAN.annualBilledUsd).toBeLessThan(PLAN.monthlyUsd * 12);
  })
);

it.effect("describes the single paid tier with trial and both prices", () =>
  Effect.sync(() => {
    expect(describePlan(PLAN)).toBe(
      "Endless Testing: $299/mo, or $249/mo billed $2,988/yr. 7-day trial."
    );
  })
);

it.effect("sends visitors to the dashboard over https", () =>
  Effect.sync(() => {
    expect(new URL(PLAN.dashboardUrl).protocol).toBe("https:");
  })
);
