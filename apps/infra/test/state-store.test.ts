import * as Cloudflare from "@alchemy.run/cloudflare";
import { expect, it } from "@effect/vitest";

import { endlessTestingState } from "../src/state-store.js";

it("names the Alchemy state store Worker after the Endless Testing Stack", () => {
  const requested: Parameters<typeof Cloudflare.state>[0][] = [];

  endlessTestingState((options) => {
    requested.push(options);

    return Cloudflare.state(options);
  });

  expect(requested).toEqual([
    { workerName: "alchemy-state-store-endless-testing-state-store" },
  ]);
});
