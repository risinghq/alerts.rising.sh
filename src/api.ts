import { type Context, Hono } from "hono";
import { cache } from "hono/cache";
import { createMiddleware } from "hono/factory";
import type { z } from "zod";

import type { Cause } from "./incidents";
import { ISSUES_SENDER, issueMessage } from "./issues";
import { AGENTS, OPERATOR, holderOf, ownerOf } from "./owners";
import { definitionBody, muteBody, reportBody, serviceName } from "./requests";
import { statusPage } from "./status-page";
import { type Refusal, watch } from "./watch";

type App = { Bindings: Env; Variables: { owner: string } };

const refusals = {
  unknown: [404, "No such service. Define it first."],
  forbidden: [403, "Another owner defined this service."],
  full: [409, "There are too many services."],
} as const;

const identify = createMiddleware<App>(async (context, next) => {
  const owner = await ownerOf(context.req.header("Authorization"), context.env.TOKENS);
  if (!owner) return context.json({ error: "The token is missing or wrong." }, 401);

  context.set("owner", owner);
  await next();
});

const only = (...allowed: string[]) =>
  createMiddleware<App>(async (context, next) => {
    if (!allowed.includes(context.get("owner")))
      return context.json({ error: "This token may not do this." }, 403);

    await next();
  });

const onlyOperator = only(OPERATOR);

/** Visitors share one copy, so that a crowd or a crawler does not reach the Durable Object. */
const SHARED_FOR = "public, max-age=30";

export const api = new Hono<App>();

api.get("/", cache({ cacheName: "status", cacheControl: SHARED_FOR }), async (context) =>
  context.html(statusPage(await watch().publicStatus())),
);

api.get("/health", async (context) =>
  (await watch().isHealthy()) ? context.text("ok") : context.text("not healthy", 503),
);

/** Cloudflare sends its secret in a header of its own, not as a bearer token. */
api.post("/issues", async (context) => {
  const secret = context.req.header("cf-webhook-auth") ?? "";
  if ((await holderOf(secret, context.env.TOKENS)) !== ISSUES_SENDER)
    return context.json({ error: "The secret is missing or wrong." }, 401);

  return withBody(context, issueMessage, (message) => watch().hearIssue(message));
});

api.use("/v1/*", identify);

api.put("/v1/services/:id", async (context) => {
  const id = serviceName.safeParse(context.req.param("id"));
  if (!id.success) return context.json({ error: "The name of the service is not valid." }, 400);

  return withBody(context, definitionBody, (definition) =>
    watch().define(id.data, context.get("owner"), definition),
  );
});

api.put("/v1/services/:id/report", (context) =>
  withBody(context, reportBody, (report) =>
    watch().report(context.req.param("id"), context.get("owner"), report),
  ),
);

api.delete("/v1/services/:id", async (context) =>
  answer(context, await watch().remove(context.req.param("id"), context.get("owner"))),
);

api.post("/v1/services/:id/test", async (context) =>
  answer(context, await watch().sendTest(context.req.param("id"), context.get("owner"))),
);

api.get("/v1/open", only(OPERATOR, AGENTS), async (context) => context.json(await watch().open()));

api.get("/v1/status", onlyOperator, async (context) => context.json(await watch().status()));

api.get("/v1/history", onlyOperator, async (context) => context.json(await watch().history()));

api.put("/v1/mutes/:kind/:name", onlyOperator, async (context) => {
  const cause = causeOf(context.req.param("kind"), context.req.param("name"));
  if (!cause) return context.notFound();

  return withBody(context, muteBody, ({ minutes }) => watch().mute(cause, minutes));
});

api.delete("/v1/mutes/:kind/:name", onlyOperator, async (context) => {
  const cause = causeOf(context.req.param("kind"), context.req.param("name"));
  if (!cause) return context.notFound();

  await watch().unmute(cause);

  return context.body(null, 204);
});

function causeOf(kind: string, name: string): Cause | undefined {
  if (kind === "hosts") return { host: name };
  if (kind === "services") return { service: name };

  return undefined;
}

/** Runs `apply` with a valid body. */
async function withBody<Body>(
  context: Context<App>,
  schema: z.ZodType<Body>,
  apply: (body: Body) => Promise<Refusal | undefined | void>,
): Promise<Response> {
  const body = schema.safeParse(await context.req.json().catch(() => undefined));
  if (!body.success) return context.json({ error: "The body is not valid.", issues: body.error.issues }, 400);

  return answer(context, await apply(body.data));
}

function answer(context: Context<App>, refusal: Refusal | undefined | void): Response {
  if (!refusal) return context.body(null, 204);

  const [status, error] = refusals[refusal];

  return context.json({ error }, status);
}
