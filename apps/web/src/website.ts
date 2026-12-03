import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

const websiteProps = {
  assets: { htmlHandling: "drop-trailing-slash" },
  main: "src/entry.server.ts",
  rootDir: "../web",
  workersDev: true,
} satisfies Cloudflare.Website.ViteProps;

export class Website extends Cloudflare.Website.Vite<Website>()(
  "Website",
  Effect.succeed(websiteProps)
) {}
