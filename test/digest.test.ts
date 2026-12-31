import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { works } from "./fixtures";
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

describe("the daily digest", () => {
  const beforeEight = Date.UTC(2027, 0, 1, 12, 50);

  it("holds the notes, once, at eight in Lima", async () => {
    await world.addReporter("sam", undefined, () => ({ notes: ["Errors in the log: 2."] }));
    await world.run(2);
    vi.setSystemTime(beforeEight);
    await world.run(9);
    expect(world.mails).toEqual([]);

    await world.run(20);
    expect(world.subjects).toEqual(["Daily summary of the services"]);
    expect(world.mails[0]!.text).toBe("Sam:\n- Errors in the log: 2.");
  });

  it("is not sent on a good day", async () => {
    await world.addReporter("sam", undefined, works);
    await world.run(2);
    vi.setSystemTime(beforeEight);
    await world.run(20);

    expect(world.mails).toEqual([]);
  });
});
