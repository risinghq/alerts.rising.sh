import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loggedOut, works } from "./fixtures";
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

describe("a problem of one service", () => {
  it("is no news when it ends within five minutes", async () => {
    let report = loggedOut;
    await world.addReporter("sam", undefined, () => report());
    await world.run(4);
    report = works as typeof loggedOut;
    await world.run(30);

    expect(world.mails).toEqual([]);
  });

  it("stays one incident while it comes and goes", async () => {
    let isBroken = true;
    await world.addReporter("sam", undefined, () => (isBroken ? loggedOut() : {}));
    await world.run(10);

    for (let round = 0; round < 5; round++) {
      isBroken = !isBroken;
      await world.run(8);
    }
    expect(world.subjects).toEqual(["Sam: Not connected to WhatsApp"]);

    isBroken = false;
    await world.run(15);
    expect(world.subjects.at(-1)).toBe("Re: Sam: Not connected to WhatsApp");
    expect(world.mails).toHaveLength(2);
  });

  it("returns in silence, unless it lasts", async () => {
    let isBroken = true;
    await world.addReporter("sam", undefined, () => (isBroken ? loggedOut() : {}));
    await world.run(10);
    isBroken = false;
    await world.run(60);
    expect(world.mails).toHaveLength(2);

    isBroken = true;
    await world.run(20);
    isBroken = false;
    await world.run(60);
    expect(world.mails).toHaveLength(2);

    isBroken = true;
    await world.run(40);
    expect(world.mails).toHaveLength(3);
    expect(world.mails[2]!.text).toContain("broken again");

    isBroken = false;
    await world.run(15);
    expect(world.mails).toHaveLength(4);
    expect(world.mails[3]!.text).toContain("Works again");
  });

  it("is told apart from one that began long before", async () => {
    const problems = [{ id: "page", title: "The page cannot be read" }];
    await world.addReporter("messages", undefined, () => ({ problems: [...problems] }));
    await world.run(60);
    problems.push({ id: "gateway", title: "The gateway does not answer" });
    await world.run(10);

    expect(world.subjects).toEqual([
      "Messages: The page cannot be read",
      "Messages: The gateway does not answer",
    ]);
  });

  it("opens no incident while the service is muted", async () => {
    await world.addReporter("sam", undefined, loggedOut);
    await world.request("PUT", "/v1/mutes/services/sam", { minutes: 30 }, "ops-token");
    await world.run(29);
    expect(world.mails).toEqual([]);

    await world.run(5);
    expect(world.mails).toHaveLength(1);
  });

  it("ends without a mail when the service is taken away", async () => {
    await world.addReporter("sam", undefined, () => undefined);
    await world.run(10);
    expect(world.mails).toHaveLength(1);

    await world.request("DELETE", "/v1/services/sam");
    await world.run(30);
    expect(world.mails).toHaveLength(1);
  });
});
