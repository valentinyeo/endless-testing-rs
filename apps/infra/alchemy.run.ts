import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

import { Website } from "../web/src/website.js";
import {
  declareEndlessResources,
  ENDLESS_CRON_LIST,
  ENDLESS_DOMAINS,
} from "./src/resources.js";
import { endlessTestingState } from "./src/state-store.js";

export default Alchemy.Stack(
  "EndlessTesting",
  {
    providers: Cloudflare.providers(),
    state: endlessTestingState(),
  },
  Effect.gen(function* stack() {
    const stage = yield* Stage;
    const resources = yield* declareEndlessResources(stage);
    const website = yield* Website;

    return {
      allocationCacheTitle: resources.allocationCache.title,
      brandDocsBucket: resources.brandDocs.bucketName,
      crons: ENDLESS_CRON_LIST,
      databaseName: resources.database.databaseName,
      domains: ENDLESS_DOMAINS,
      eventsDataset: resources.eventsDataset.dataset,
      websiteUrl: website.url,
    };
  })
);
