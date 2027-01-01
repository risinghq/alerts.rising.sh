import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { World } from "./world";

let world: World;

beforeEach(async () => {
  world = new World();
  await world.request("PUT", "/v1/services/sam", { title: "Sam" });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

const repeatedId = { id: "a", title: "A" };

async function statusOf(path: string, token: string) {
  return (await world.request("GET", path, undefined, token)).status;
}

describe("the requests", () => {
  it.each([
    { name: "no known token", path: "/v1/services/sam", body: { title: "Sam" }, token: "wrong", status: 401 },
    {
      name: "a service of another owner",
      path: "/v1/services/sam",
      body: { title: "Sam" },
      token: "school-token",
      status: 403,
    },
    {
      name: "a report for it",
      path: "/v1/services/sam/report",
      body: {},
      token: "school-token",
      status: 403,
    },
    { name: "a report before the definition", path: "/v1/services/azumi/report", body: {}, status: 404 },
    { name: "a name that is no name", path: "/v1/services/Sam%20I", body: { title: "Sam" }, status: 400 },
    {
      name: "a field nobody knows",
      path: "/v1/services/sam",
      body: { title: "Sam", hots: "x" },
      status: 400,
    },
    { name: "a title of two lines", path: "/v1/services/sam", body: { title: "Sam\nBcc: you" }, status: 400 },
    {
      name: "one problem twice",
      path: "/v1/services/sam/report",
      body: { problems: [repeatedId, repeatedId] },
      status: 400,
    },
    { name: "a mute from a source", path: "/v1/mutes/services/sam", body: { minutes: 5 }, status: 403 },
    { name: "a good report", path: "/v1/services/sam/report", body: { problems: [repeatedId] }, status: 204 },
  ])("answers $status to $name", async ({ path, body, token, status }) => {
    expect((await world.request("PUT", path, body, token)).status).toBe(status);
  });

  it("shows the state to the operator only", async () => {
    expect((await world.request("GET", "/v1/status")).status).toBe(403);

    const status = await (await world.request("GET", "/v1/status", undefined, "ops-token")).json();
    expect(status).toMatchObject({ services: [{ id: "sam", owner: "bots" }], incidents: [], mutes: [] });
  });

  it("shows agents what is open and nothing else", async () => {
    expect(await statusOf("/v1/open", "agents-token")).toBe(200);
    expect(await statusOf("/v1/open", "bots-token")).toBe(403);
    expect(await statusOf("/v1/status", "agents-token")).toBe(403);
  });

  it("sends a test mail and remembers it", async () => {
    expect((await world.request("POST", "/v1/services/sam/test")).status).toBe(204);
    expect(world.subjects).toEqual(["Sam: test"]);
    expect((await world.request("GET", "/v1/history")).status).toBe(403);

    const history = await (await world.request("GET", "/v1/history", undefined, "ops-token")).json();
    expect(history).toMatchObject([{ subject: "Sam: test" }]);
  });
});
