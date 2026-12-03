import type { BillingValue, PlanPropsValue } from "../../client/plan/model.js";

export const planCopy = {
  billingLabel: "Billing period",
  ctaLabel: "Start the free trial",
  pricingLabel: "Pricing",
};

export const billingNames = {
  annual: "Annual",
  monthly: "Monthly",
} as const;

export const usd = (amount: number) => `$${amount.toLocaleString("en-US")}`;

export const trialLabel = ({ trialDays }: PlanPropsValue) =>
  `${trialDays}-day free trial`;

export const priceLabel = (props: PlanPropsValue, billing: BillingValue) =>
  `${usd(billing === "annual" ? props.annualMonthlyUsd : props.monthlyUsd)}/mo`;

export const billingNote = (props: PlanPropsValue, billing: BillingValue) =>
  billing === "annual"
    ? `Billed ${usd(props.annualBilledUsd)} a year. You save ${usd(props.annualSavingsUsd)}.`
    : "Billed monthly.";
