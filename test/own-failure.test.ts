import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addComputer, loggedOut } from "./fixtures";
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

describe("this service itself", () => {
  it("sends a mail later when the mail service refuses it", async () => {
    await world.addReporter("sam", undefined, loggedOut);
    world.isMailDown = true;
    await world.run(30);
    expect(world.mails).toEqual([]);
    expect((await world.request("GET", "/health")).status).toBe(503);

    world.isMailDown = false;
    await world.run(3);
    expect(world.mails).toHaveLength(1);
    expect((await world.request("GET", "/health")).status).toBe(200);
  });

  it("does not take its own pause for the silence of the others", async () => {
    await addComputer(world, () => true);
    await world.run(5);
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await world.pass();
    await world.run(10);

    expect(world.mails).toEqual([]);
  });
});
