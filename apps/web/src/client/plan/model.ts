import { Schema } from "effect";

import { effectUiHandoff } from "../effect-ui-handoff.js";

export const Billing = Schema.Literals(["annual", "monthly"]);

export type BillingValue = typeof Billing.Type;

export const PlanAuditProposal = Schema.Struct({
  bakeDiff: Schema.String,
  element: Schema.String,
  originalCopy: Schema.String,
  rationale: Schema.String,
  selector: Schema.String,
  variantCopy: Schema.String,
});

export type PlanAuditProposalValue = typeof PlanAuditProposal.Type;

export const PlanProps = Schema.Struct({
  annualBilledUsd: Schema.Int,
  annualMonthlyUsd: Schema.Int,
  annualSavingsUsd: Schema.Int,
  auditError: Schema.optionalKey(Schema.String),
  auditProposals: Schema.optionalKey(Schema.Array(PlanAuditProposal)),
  auditUrl: Schema.optionalKey(Schema.String),
  dashboardUrl: Schema.String,
  monthlyUsd: Schema.Int,
  name: Schema.String,
  summary: Schema.String,
  trialDays: Schema.Int,
});

export type PlanPropsValue = typeof PlanProps.Type;

export const Model = Schema.Struct({ billing: Billing });

export type PlanModel = typeof Model.Type;

export const initialModel: PlanModel = { billing: "annual" };

export const planRootId = "plan-effect-ui";

export const planHandoffId = "plan-effect-ui-handoff";

export const PlanHandoff = effectUiHandoff(PlanProps);
