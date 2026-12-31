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

  it("is told after one report, because a report stands until the next one", async () => {
    const backup = { problems: [{ id: "failed", title: "The backup failed" }] };
    const services = [
      ["nightly", 86_400],
      ["manual", undefined],
    ] as const;
    for (const [id, reportsEvery] of services) {
      await world.request("PUT", `/v1/services/${id}`, { title: id, reportsEvery });
      await world.request("PUT", `/v1/services/${id}/report`, backup);
    }
    await world.run(6);

    expect(world.subjects.toSorted()).toEqual(["manual: The backup failed", "nightly: The backup failed"]);
  });

  it("is told when it keeps coming back, though it never lasts", async () => {
    let minute = 0;
    await world.addReporter("sam", undefined, () => (minute++ % 4 < 3 ? loggedOut() : {}));
    await world.run(15);
    expect(world.mails).toEqual([]);

    await world.run(45);
    expect(world.subjects).toEqual(["Sam: Not connected to WhatsApp"]);
    expect(world.mails[0]!.text).toContain("comes and goes");
  });

  it("is told in the same conversation when it joins an open incident", async () => {
    const problems = [{ id: "page", title: "The page cannot be read" }];
    await world.addReporter("messages", undefined, () => ({ problems: [...problems] }));
    await world.run(10);
    problems.push({ id: "gateway", title: "The gateway does not answer" });
    problems.push({ id: "queue", title: "Messages are not leaving" });
    await world.run(4);
    expect(world.mails).toHaveLength(1);

    await world.run(30);
    expect(world.subjects).toEqual([
      "Messages: The page cannot be read",
      "Re: Messages: The page cannot be read",
    ]);
    expect(world.mails[1]!.text).toContain("The gateway does not answer");
    expect(world.mails[1]!.text).toContain("Messages are not leaving");
    expect(world.mails[1]!.text).not.toContain("The page cannot be read");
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

  it("is one mail when many sites of the service fail together", async () => {
    const probes = Array.from({ length: 40 }, (_, index) => ({
      id: `site-${index}`,
      title: `Site ${index} does not open`,
      url: `https://site-${index}.example.org/`,
    }));
    await world.request("PUT", "/v1/services/sites", { title: "Sites", probes });
    await world.run(3);
    for (const { url } of probes) world.answers.set(url, "unreachable");
    await world.run(20);

    expect(world.subjects).toEqual(["Sites: 40 problems"]);
  });

  it("is an answer without the expected status or text", async () => {
    const api = { id: "api", title: "The API fails", url: "https://api.example.org/me", status: 401 };
    const page = { id: "page", title: "The page fails", url: "https://example.org/", text: "Shop" };
    await world.request("PUT", "/v1/services/shop", { title: "Shop", probes: [api, page] });
    world.answers.set(api.url, 401);
    world.pages.set(page.url, "<h1>Shop</h1>");
    await world.run(10);
    expect(world.mails).toEqual([]);

    world.answers.set(api.url, 200);
    world.pages.set(page.url, "<h1>This domain is for sale</h1>");
    await world.run(10);
    expect(world.subjects).toEqual(["Shop: 2 problems"]);
    expect(world.mails[0]!.text).toContain("It answered with status 200.");
    expect(world.mails[0]!.text).toContain('The answer does not contain "Shop".');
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
