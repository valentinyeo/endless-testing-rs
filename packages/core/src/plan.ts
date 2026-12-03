import { Schema } from "effect";

export const Plan = Schema.Struct({
  annualBilledUsd: Schema.Int,
  annualMonthlyUsd: Schema.Int,
  dashboardUrl: Schema.String,
  monthlyUsd: Schema.Int,
  name: Schema.String,
  trialDays: Schema.Int,
});

export type Plan = typeof Plan.Type;

export const PLAN: Plan = {
  annualBilledUsd: 2988,
  annualMonthlyUsd: 249,
  dashboardUrl: "https://dash.endlesstesting.ai/",
  monthlyUsd: 299,
  name: "Endless Testing",
  trialDays: 7,
};

export const annualSavingsUsd = (plan: Plan): number =>
  plan.monthlyUsd * 12 - plan.annualBilledUsd;

const formatUsd = (amount: number): string =>
  `$${amount.toLocaleString("en-US")}`;

export const describePlan = (plan: Plan): string =>
  `${plan.name}: ${formatUsd(plan.monthlyUsd)}/mo, or ${formatUsd(plan.annualMonthlyUsd)}/mo billed ${formatUsd(plan.annualBilledUsd)}/yr. ${plan.trialDays}-day trial.`;
