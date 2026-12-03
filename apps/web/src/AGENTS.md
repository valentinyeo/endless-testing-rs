# Effect UI

These rules cover `client/` and `features/` under `apps/web/src/`. Server and infrastructure modules follow the root `AGENTS.md`.

## Browser code

- Keep props, Model and Messages schema-backed. Props are the document's inputs. The Model owns local state; the server owns durable facts.
- Keep views pure. A view renders the Model and emits Messages. `update` handles the Message and returns the next Model or launches a named Command.
- Define Commands with `Command.Service` and implement them with `Command.make`. Run network, clipboard, time and other I/O there. Return a typed result Message.
- Use stable keys for lists. Keep native controls when the browser already supplies their behavior. Follow the root color and focus rules.
- Do not import server modules, `@endless-testing/core` handlers or XState into browser code. Keep credentials and private data out of props, Models, Messages, and Commands.

## Documents and hydration

`entry.server.ts` dispatches requests. `server/document.ts` emits one head and document from the rendered page, its entry assets, and its handoff. `server/plan-summary.ts` turns the pricing in `@endless-testing/core/plan` into the page's props. `website.ts` composes `Cloudflare.Website.Vite`. The Vite build calls the same Worker handler to prerender `prerenderPaths`.

`effect-ui.ts` registers the browser entries and reads their assets from the client manifest. Each entry hydrates one root and its handoff.

Normal links load a new document. Each document carries its own serialized props and state. Do not replace a mounted component's props to simulate navigation.

| Home | Responsibility |
| --- | --- |
| `client/plan/`, `features/plan/` | Plan summary Model, Messages, hydration, and view |
| `server/` | Server render, document shell, and security headers |

## Prove behavior

Use `@effect/vitest`, Effect UI Story for Messages and Commands, and `HtmlScene` for the real view. Exercise each state transition through its Message. Use accessible names and roles for controls. Prefer properties for input ranges and histories.
