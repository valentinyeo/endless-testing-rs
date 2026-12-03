import {
  annualSavingsUsd,
  describePlan,
  PLAN,
} from "@endless-testing/core/plan";

import type { PlanProps } from "../client/plan/model.js";

export const planProps: typeof PlanProps.Type = {
  annualBilledUsd: PLAN.annualBilledUsd,
  annualMonthlyUsd: PLAN.annualMonthlyUsd,
  annualSavingsUsd: annualSavingsUsd(PLAN),
  dashboardUrl: PLAN.dashboardUrl,
  monthlyUsd: PLAN.monthlyUsd,
  name: PLAN.name,
  summary: describePlan(PLAN),
  trialDays: PLAN.trialDays,
};
