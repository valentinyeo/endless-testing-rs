import { expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  analyticsDatasetProps,
  d1DatabaseProps,
  ENDLESS_BINDING_NAMES,
  ENDLESS_CRON_LIST,
  ENDLESS_DOMAINS,
  kvNamespaceProps,
  r2BucketProps,
  stageResourcePolicy,
} from "../src/resources.js";

const NonProdStage = Schema.NonEmptyString.check(
  Schema.makeFilter((stage) => stage !== "prod")
);

it.prop(
  "a non-production stage never adopts, retains, or claims a production name",
  { stage: NonProdStage },
  ({ stage }) => {
    expect(stageResourcePolicy(stage)).toStrictEqual({
      adoptExisting: false,
      retainOnDestroy: false,
    });
    expect(d1DatabaseProps(stage)).toStrictEqual({});
    expect(kvNamespaceProps(stage)).toStrictEqual({});
    expect(r2BucketProps(stage)).toStrictEqual({});
    expect(analyticsDatasetProps(stage)).toStrictEqual({
      dataset: `ab_events_${stage}`,
    });
  }
);

it("the prod stage adopts and retains the existing named resources", () => {
  expect(stageResourcePolicy("prod")).toStrictEqual({
    adoptExisting: true,
    retainOnDestroy: true,
  });
  expect(d1DatabaseProps("prod")).toStrictEqual({
    name: "endlesstesting-prod",
  });
  expect(kvNamespaceProps("prod")).toStrictEqual({
    title: "ALLOCATION_CANDIDATES_KV",
  });
  expect(r2BucketProps("prod")).toStrictEqual({
    name: "endlesstesting-brand-docs",
  });
  expect(analyticsDatasetProps("prod")).toStrictEqual({
    dataset: "ab_events",
  });
});

it("domains, crons, and bindings match what the Worker expects", () => {
  const hosts = Object.values(ENDLESS_DOMAINS);

  expect(new Set(hosts).size).toBe(6);
  expect(
    hosts.every(
      (host) =>
        host === "endlesstesting.ai" || host.endsWith(".endlesstesting.ai")
    )
  ).toBe(true);
  expect(ENDLESS_CRON_LIST).toStrictEqual(["*/5 * * * *", "0 8 * * 1"]);
  expect(Object.values(ENDLESS_BINDING_NAMES).toSorted()).toStrictEqual([
    "AB_EVENTS_WAE",
    "ALLOCATION_CANDIDATES_KV",
    "BRAND_DOCS_R2",
    "BROWSER",
    "DB",
  ]);
});
