import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addComputer, classroom, site } from "./fixtures";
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

describe("an outage of a computer", () => {
  it("sends one mail for everything on it, and one when it is back", async () => {
    let isOnline = true;
    await addComputer(world, () => isOnline);
    await world.run(10);
    expect(world.mails).toEqual([]);

    isOnline = false;
    world.answers.set(site, 503).set(classroom, "unreachable");
    await world.run(92);
    expect(world.subjects).toEqual(["basement does not respond: 4 services affected"]);
    expect(world.mails[0]!.text).toContain("Sam: Not running");
    expect(world.mails[0]!.text).toContain("It answered with status 503.");

    isOnline = true;
    world.answers.clear();
    await world.run(60);
    expect(world.subjects).toEqual([
      "basement does not respond: 4 services affected",
      "Re: basement does not respond: 4 services affected",
    ]);
    expect(world.mails[1]!.headers["In-Reply-To"]).toBe("<mail-1@example.org>");
    expect(world.mails[1]!.text).toContain("Works again");
    expect(world.mails[1]!.text).not.toContain("Still broken");
  });

  it("names what stays broken, and says when that works too", async () => {
    let isOnline = true;
    await addComputer(world, () => isOnline);
    await world.run(5);

    isOnline = false;
    world.answers.set(site, 503);
    await world.run(20);
    isOnline = true;
    await world.run(29);
    expect(world.mails).toHaveLength(1);

    await world.run(5);
    expect(world.mails).toHaveLength(2);
    expect(world.mails[1]!.text).toContain("Still broken:\n\n- School: The site fails");

    world.answers.clear();
    await world.run(15);
    expect(world.mails).toHaveLength(3);
    expect(world.mails[2]!.subject).toBe(world.mails[1]!.subject);
    expect(world.mails[2]!.text).toContain("Works again");
  });

  it("does not blame the computer when one of its services stops", async () => {
    await addComputer(world, () => true);
    await world.addReporter("crasher", "basement", () => undefined);
    await world.run(20);

    expect(world.subjects).toEqual(["Crasher: Not running, or without internet"]);
  });
});
