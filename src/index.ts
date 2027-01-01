import { Hono } from "hono";
import { cache } from "hono/cache";
import { handleRequest } from "virtual:solid-ssr-handler";

import { api } from "./api/routes";
import { watch } from "./watch";

export { Watch } from "./watch";

const app = new Hono<{ Bindings: Env }>();

/** Visitors share one copy, so that a crowd or a crawler does not reach the Durable Object. */
const shared = cache({ cacheName: "status", cacheControl: "public, max-age=30" });

function servePage(request: Request): Promise<Response> {
  const event = { locals: { publicStatus: () => watch().publicStatus() } };

  return handleRequest(request, { event, serverFunctions: { event } });
}

// The page, and the function its open copies call to stay current.
app.get("/", shared, (context) => servePage(context.req.raw));
app.get("/_server/*", shared, (context) => servePage(context.req.raw));

app.route("/", api);

export default {
  fetch: app.fetch,
  async scheduled() {
    await watch().pass();
  },
} satisfies ExportedHandler<Env>;
