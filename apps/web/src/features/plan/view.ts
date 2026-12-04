import type { Html } from "effect/ui/html";

import { Message } from "../../client/plan/message.js";
import type {
  BillingValue,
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

export const view = (h: PlanHtml, props: PlanPropsValue, model: PlanModel) =>
  h.main
    .class(planStyles.page)
    .children(nav(h), heading(h, props), pricing(h, props, model));
