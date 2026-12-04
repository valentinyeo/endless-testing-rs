import * as Cloudflare from "@alchemy.run/cloudflare";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import * as Effect from "effect/Effect";

export const ENDLESS_DOMAINS = {
  admin: "admin.endlesstesting.ai",
  api: "api.endlesstesting.ai",
  appbe: "appbe.endlesstesting.ai",
  dashboard: "dash.endlesstesting.ai",
  docs: "docs.endlesstesting.ai",
  landing: "endlesstesting.ai",
} as const;

export const ENDLESS_CRONS = {
  evaluator: "*/5 * * * *",
  weeklyReport: "0 8 * * 1",
} as const;

export const ENDLESS_CRON_LIST = [
  ENDLESS_CRONS.evaluator,
  ENDLESS_CRONS.weeklyReport,
] as const;

export const ENDLESS_RESOURCE_NAMES = {
  analyticsDataset: "ab_events",
  brandDocsBucket: "endlesstesting-brand-docs",
  database: "endlesstesting-prod",
  kvNamespace: "ALLOCATION_CANDIDATES_KV",
} as const;

export const ENDLESS_BINDING_NAMES = {
  allocationCache: "ALLOCATION_CANDIDATES_KV",
  analytics: "AB_EVENTS_WAE",
  brandDocs: "BRAND_DOCS_R2",
  browser: "BROWSER",
  database: "DB",
} as const;

export const isProdStage = (stage: string): boolean => stage === "prod";

export const stageResourcePolicy = (stage: string) => ({
  adoptExisting: isProdStage(stage),
  retainOnDestroy: isProdStage(stage),
});

export const d1DatabaseProps = (stage: string): Cloudflare.D1.DatabaseProps =>
  isProdStage(stage) ? { name: ENDLESS_RESOURCE_NAMES.database } : {};

export const kvNamespaceProps = (stage: string): Cloudflare.KV.NamespaceProps =>
  isProdStage(stage) ? { title: ENDLESS_RESOURCE_NAMES.kvNamespace } : {};

export const r2BucketProps = (stage: string): Cloudflare.R2.BucketProps =>
  isProdStage(stage) ? { name: ENDLESS_RESOURCE_NAMES.brandDocsBucket } : {};

export const analyticsDatasetProps = (
  stage: string
): Cloudflare.AnalyticsEngine.DatasetProps => ({
  dataset: isProdStage(stage)
    ? ENDLESS_RESOURCE_NAMES.analyticsDataset
    : `${ENDLESS_RESOURCE_NAMES.analyticsDataset}_${stage}`,
});

export const declareEndlessResources = Effect.fn(
  "infra.declareEndlessResources"
)(function* declareEndlessResources(stage: string) {
  const policy = stageResourcePolicy(stage);

  const database = yield* Cloudflare.D1.Database(
    "EndlessTestingDb",
    d1DatabaseProps(stage)
  ).pipe(adopt(policy.adoptExisting), retain(policy.retainOnDestroy));

  const allocationCache = yield* Cloudflare.KV.Namespace(
    "AllocationCandidatesKv",
    kvNamespaceProps(stage)
  ).pipe(adopt(policy.adoptExisting), retain(policy.retainOnDestroy));

  const brandDocs = yield* Cloudflare.R2.Bucket(
    "BrandDocsBucket",
    r2BucketProps(stage)
  ).pipe(adopt(policy.adoptExisting), retain(policy.retainOnDestroy));

  const eventsDataset = yield* Cloudflare.AnalyticsEngine.Dataset(
    "AbEventsDataset",
    analyticsDatasetProps(stage)
  );

  return {
    allocationCache,
    brandDocs,
    database,
    eventsDataset,
  };
});
