import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

import { Website } from "../web/src/website.js";
import { endlessTestingState } from "./src/state-store.js";

export default Alchemy.Stack(
  "EndlessTesting",
  {
    providers: Cloudflare.providers(),
    state: endlessTestingState(),
  },
  Effect.gen(function* stack() {
    const website = yield* Website;

    return { websiteUrl: website.url };
  })
);
