import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { World } from "./world";

let world: World;

beforeEach(() => {
  world = new World();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

const beforeEight = Date.UTC(2027, 0, 1, 12, 55);
const nextDay = Date.UTC(2027, 0, 2, 12, 55);

/** A message with the fields that Cloudflare sends, as captured on 2027-01-01. */
const message = (issue: Record<string, unknown> = {}) => ({
  name: "alerts",
  text: "New issue detected in shop.",
  alert_type: "workers_observability_issue_detected",
  data: {
    issue: {
      id: "53de6e86",
      title: "TypeError · No such order",
      type: "ISSUE_TYPE_LOG",
      status: "ISSUE_STATUS_ACTIVE",
      count: "1",
      services: [{ type: "SERVICE_TYPE_WORKER", name: "shop" }],
      ...issue,
    },
  },
});

async function runPastEight(beforeIt: number) {
  vi.setSystemTime(beforeIt);
  await world.run(10);
}

describe("an issue from Cloudflare", () => {
  beforeEach(() => world.run(1));

  it("is in one daily summary and in no mail of its own", async () => {
    expect((await world.hearIssue(message())).status).toBe(204);
    await world.run(60);
    expect(world.mails).toEqual([]);

    await runPastEight(beforeEight);
    await runPastEight(nextDay);
    expect(world.mails.map(({ text }) => text)).toEqual([
      "New errors in the code:\n- shop: TypeError · No such order",
    ]);
  });

  it("waits for a summary that leaves", async () => {
    await world.hearIssue(message());
    world.isMailDown = true;
    await runPastEight(beforeEight);

    world.isMailDown = false;
    await world.run(1);
    expect(world.subjects).toEqual(["Daily summary of the services"]);
  });

  it.each([
    {
      name: "was resolved before the summary",
      messages: [message(), message({ status: "ISSUE_STATUS_RESOLVED" })],
    },
    { name: "is a scanner at the door", messages: [message({ type: "ISSUE_TYPE_SECURITY" })] },
  ])("is left out when it $name", async ({ messages }) => {
    for (const each of messages) await world.hearIssue(each);
    await runPastEight(beforeEight);

    expect(world.mails).toEqual([]);
  });

  it.each([
    { name: "the test message", body: { name: "alerts", text: "Hello World!" }, status: 204 },
    { name: "a message it cannot read", body: { data: { issue: {} } }, status: 400 },
    { name: "a wrong secret", body: message(), secret: "wrong", status: 401 },
    { name: "the token of a service", body: message(), secret: "bots-token", status: 401 },
  ])("answers $status to $name", async ({ body, secret, status }) => {
    expect((await world.hearIssue(body, secret)).status).toBe(status);
  });
});
