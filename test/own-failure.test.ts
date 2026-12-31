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

  it("goes on when the mail service never answers", async () => {
    await world.addReporter("sam", undefined, loggedOut);
    await world.run(5);
    world.isMailHanging = true;
    const realTimeout = globalThis.setTimeout;
    const hurry = ((callback: () => void) => realTimeout(callback, 10)) as typeof setTimeout;
    const timer = vi.spyOn(globalThis, "setTimeout").mockImplementation(hurry);
    await world.run(1);
    timer.mockRestore();
    expect(world.mails).toEqual([]);

    world.isMailHanging = false;
    await world.run(1);
    expect(world.mails).toHaveLength(1);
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
