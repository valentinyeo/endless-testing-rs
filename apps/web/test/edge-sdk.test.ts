import { expect, it } from "@effect/vitest";

import {
  EDGE_SDK_BODY,
  MAX_EDGE_SDK_BYTES,
} from "../src/server/edge-sdk.js";

const sdkBytes = () => new TextEncoder().encode(EDGE_SDK_BODY).length;

const requiredFragments = [
  "AB_CONFIG",
  "by-url-allocations",
  "localStorage",
  "sendBeacon",
  "textContent",
  "innerHTML",
  "conversion",
  "cal.com",
  "btn-primary",
];

it("the edge sdk stays under the byte ceiling", () => {
  const bytes = sdkBytes();

  expect(bytes).toBeLessThan(MAX_EDGE_SDK_BYTES);
  expect(bytes).toBeGreaterThan(400);
});

it("the edge sdk carries the stage zero behaviours", () => {
  for (const fragment of requiredFragments) {
    expect(EDGE_SDK_BODY).toContain(fragment);
  }
});
