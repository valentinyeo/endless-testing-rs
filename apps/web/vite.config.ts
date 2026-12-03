import tailwindcss from "@tailwindcss/vite";
import { Predicate, Schema } from "effect";
import { defineConfig } from "vite";

import { effectUiEntries, effectUiPlugin } from "./effect-ui.js";
import { websiteBuildPlugin } from "./website-build.js";
import { websitePreviewPlugin } from "./website-preview.js";

type WebsiteFetch = (request: Request) => Promise<Response>;

const FetchHandler = Schema.declare<WebsiteFetch>(
  (input): input is WebsiteFetch => Predicate.isFunction(input)
);

const WebsiteEntry = Schema.Struct({
  default: Schema.Struct({ fetch: FetchHandler }),
});

export default defineConfig({
  appType: "mpa",
  build: {
    outDir: "dist/client",
    rolldownOptions: { external: [/^cloudflare:/u] },
  },
  optimizeDeps: {
    entries: Object.values(effectUiEntries),
    include: ["effect/ui", "effect/ui/html"],
  },
  resolve: { dedupe: ["effect"] },
  plugins: [
    tailwindcss(),
    effectUiPlugin(),
    websiteBuildPlugin(),
    websitePreviewPlugin(),
    {
      configureServer: (server) => () => {
        server.middlewares.use((incoming, outgoing) => {
          const target = incoming.url ?? "/";

          if (!target.startsWith("/") || target.startsWith("//")) {
            outgoing.writeHead(400).end();

            return;
          }

          const url = new URL(
            `http://${incoming.headers.host ?? "dev.test"}${target}`
          );

          // @effect-diagnostics-next-line asyncFunction:off -- Connect middleware and Vite's module loader use Promises.
          const respond = async () => {
            try {
              const website = Schema.decodeUnknownSync(WebsiteEntry)(
                await server.ssrLoadModule("/src/entry.server.ts")
              ).default;

              const headers = new Headers();

              for (const [name, value] of Object.entries(incoming.headers)) {
                if (value !== undefined) {
                  headers.set(
                    name,
                    Array.isArray(value) ? value.join(", ") : value
                  );
                }
              }

              const options: RequestInit = {
                headers,
                method: incoming.method ?? "GET",
              };

              const response = await website.fetch(new Request(url, options));

              const html =
                response.headers
                  .get("content-type")
                  ?.startsWith("text/html") === true &&
                incoming.method === "GET";

              const responseBody = html
                ? await server.transformIndexHtml(target, await response.text())
                : new Uint8Array(await response.arrayBuffer());

              outgoing.writeHead(
                response.status,
                Object.fromEntries(response.headers)
              );
              outgoing.end(responseBody);
            } catch (error) {
              server.config.logger.error(String(error));
              outgoing.writeHead(500).end("Development website unavailable");
            }
          };

          void respond();
        });
      },
      name: "website-dev",
    },
  ],
});
