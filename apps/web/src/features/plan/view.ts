import type { Html } from "effect/ui/html";

import { Message } from "../../client/plan/message.js";
import type {
  BillingValue,
  PlanAuditProposalValue,
  PlanModel,
  PlanPropsValue,
} from "../../client/plan/model.js";
import {
  billingNames,
  billingNote,
  planCopy,
  priceLabel,
  trialLabel,
} from "./copy.js";
import { planStyles } from "./plan.styles.js";

type PlanHtml = Html.H<typeof Message.Type>;

const billingButton = (h: PlanHtml, model: PlanModel, billing: BillingValue) =>
  h.button
    .key(billing)
    .attrs({
      "aria-pressed": model.billing === billing ? "true" : "false",
      class: planStyles.toggle,
      type: "button",
    })
    .on("click", Message.ChoseBilling({ billing }))
    .children(billingNames[billing]);

const heading = (h: PlanHtml, props: PlanPropsValue) =>
  h.header
    .class(planStyles.header)
    .children(
      h.p.class(planStyles.eyebrow).children(trialLabel(props)),
      h.el("h1").attrs({ class: planStyles.title }).children(props.name),
      h.p.class(planStyles.lead).children(props.summary)
    );

const nav = (h: PlanHtml) =>
  h.nav
    .attrs({ "aria-label": "Site", class: planStyles.nav })
    .children(
      h.a
        .attrs({ class: planStyles.navLink, href: "/app" })
        .children("Dashboard"),
      h.a.attrs({ class: planStyles.navLink, href: "/docs" }).children("Docs")
    );

const pricing = (h: PlanHtml, props: PlanPropsValue, model: PlanModel) =>
  h.section
    .attrs({ "aria-label": planCopy.pricingLabel, class: planStyles.card })
    .children(
      h.div
        .attrs({
          "aria-label": planCopy.billingLabel,
          class: planStyles.toggles,
          role: "group",
        })
        .children(
          billingButton(h, model, "annual"),
          billingButton(h, model, "monthly")
        ),
      h.p.class(planStyles.price).children(priceLabel(props, model.billing)),
      h.p.class(planStyles.note).children(billingNote(props, model.billing)),
      h.a
        .attrs({ class: planStyles.cta, href: props.dashboardUrl })
        .children(planCopy.ctaLabel)
    );

const auditForm = (h: PlanHtml, props: PlanPropsValue) =>
  h.form
    .attrs({ action: "/", class: "grid gap-tight", method: "get" })
    .children(
      h.label
        .attrs({ class: "text-sm font-medium", for: "audit-url" })
        .children("Try a 60-second live audit"),
      h.input
        .attr("value", props.auditUrl ?? "")
        .attrs({
          class: planStyles.input,
          id: "audit-url",
          name: "audit",
          placeholder: "https://valentinyeo.com",
          type: "url",
        }),
      h.button
        .attrs({ class: planStyles.cta, type: "submit" })
        .children("Preview 2 safe tests")
    );

const auditProposalItem = (h: PlanHtml, proposal: PlanAuditProposalValue) =>
  h.li.class("grid gap-tight").children(
    h.p
      .class(planStyles.note)
      .children(`${proposal.element} (${proposal.selector})`),
    h.p
      .class(planStyles.note)
      .children(`${proposal.originalCopy} -> ${proposal.variantCopy}`),
    h.p.class(planStyles.note).children(proposal.rationale),
    h.pre.class(planStyles.diff).children(proposal.bakeDiff)
  );

const auditErrorNote = (h: PlanHtml, props: PlanPropsValue) => {
  if (props.auditError === undefined) {
    return null;
  }

  return h.p.class(planStyles.note).children(props.auditError);
};

const auditProposalList = (h: PlanHtml, props: PlanPropsValue) => {
  const proposals = props.auditProposals;

  if (proposals === undefined || proposals.length === 0) {
    return null;
  }

  return h.ul
    .class(planStyles.list)
    .children(...proposals.map((proposal) => auditProposalItem(h, proposal)));
};

const audit = (h: PlanHtml, props: PlanPropsValue) =>
  h.section
    .attrs({ "aria-label": "Live URL audit", class: planStyles.card })
    .children(
      auditForm(h, props),
      auditErrorNote(h, props),
      auditProposalList(h, props)
    );

export const view = (h: PlanHtml, props: PlanPropsValue, model: PlanModel) =>
  h.main
    .class(planStyles.page)
    .children(
      nav(h),
      heading(h, props),
      pricing(h, props, model),
      audit(h, props)
    );
