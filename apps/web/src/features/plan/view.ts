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
  h.div
    .class(planStyles.topBar)
    .children(
      h.div
        .class(planStyles.brandRow)
        .children(
          h.span
            .attrs({ "aria-hidden": "true", class: planStyles.brandMark })
            .children("ET"),
          h.p.class(planStyles.brand).children("Endless Testing")
        ),
      h.nav
        .attrs({ "aria-label": "Site", class: planStyles.nav })
        .children(
          h.a
            .attrs({ class: planStyles.navLink, href: "/app" })
            .children("Dashboard"),
          h.a
            .attrs({ class: planStyles.navLink, href: "/docs" })
            .children("Docs")
        )
    );

const pricing = (h: PlanHtml, props: PlanPropsValue, model: PlanModel) =>
  h.section
    .attrs({
      "aria-label": planCopy.pricingLabel,
      class: planStyles.pricingCard,
    })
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
      h.div
        .class(planStyles.priceBlock)
        .children(
          h.p
            .class(planStyles.price)
            .children(priceLabel(props, model.billing)),
          h.p
            .class(planStyles.note)
            .children(billingNote(props, model.billing))
        ),
      h.a
        .attrs({ class: planStyles.cta, href: props.dashboardUrl })
        .children(planCopy.ctaLabel),
      h.ul
        .class(planStyles.featureList)
        .children(
          h.li
            .class(planStyles.featureItem)
            .children("2.5 KB async edge script with zero flicker"),
          h.li
            .class(planStyles.featureItem)
            .children("Bayesian confidence with automatic kill switch"),
          h.li
            .class(planStyles.featureItem)
            .children("One-click winner export and commit-ready diffs")
        )
    );

const auditForm = (h: PlanHtml, props: PlanPropsValue) =>
  h.form
    .attrs({ action: "/", class: planStyles.form, method: "get" })
    .children(
      h.label
        .attrs({ class: planStyles.label, for: "audit-url" })
        .children("Try a 60-second live audit"),
      h.p
        .class(planStyles.note)
        .children(
          "Enter any public URL to preview two safe copy tests and their exact code diffs."
        ),
      h.input.attr("value", props.auditUrl ?? "").attrs({
        autocapitalize: "none",
        autocorrect: "off",
        class: planStyles.input,
        id: "audit-url",
        inputmode: "url",
        name: "audit",
        placeholder: "https://valentinyeo.com",
        type: "url",
      }),
      h.button
        .attrs({ class: planStyles.secondary, type: "submit" })
        .children("Preview 2 safe tests")
    );

const auditProposalItem = (h: PlanHtml, proposal: PlanAuditProposalValue) =>
  h.li
    .key(proposal.selector)
    .class(planStyles.proposalCard)
    .children(
      h.p
        .class(planStyles.proposalTag)
        .children(`${proposal.element} (${proposal.selector})`),
      h.p
        .class(planStyles.proposalChange)
        .children(`${proposal.originalCopy} -> ${proposal.variantCopy}`),
      h.p.class(planStyles.note).children(proposal.rationale),
      h.pre.class(planStyles.diff).children(proposal.bakeDiff)
    );

const auditErrorNote = (h: PlanHtml, props: PlanPropsValue) => {
  if (props.auditError === undefined) {
    return null;
  }

  return h.p
    .attrs({ class: planStyles.auditError, role: "alert" })
    .children(props.auditError);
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
    .attrs({ "aria-label": "Live URL audit", class: planStyles.auditCard })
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
      h.div
        .class(planStyles.columns)
        .children(audit(h, props), pricing(h, props, model))
    );
