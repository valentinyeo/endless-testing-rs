import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "virtual:effect-ui-assets": new URL(
        "./test/effect-ui-assets.ts",
        import.meta.url
      ).pathname,
    },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
