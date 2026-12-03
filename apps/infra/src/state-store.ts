import * as Cloudflare from "@alchemy.run/cloudflare";

export const endlessTestingStateStoreName =
  "alchemy-state-store-endless-testing-state-store";

export const endlessTestingState = (state = Cloudflare.state) =>
  state({ workerName: endlessTestingStateStoreName });
