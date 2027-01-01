import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { World } from "./world";

const shop = "https://shop.example.org/";
const office = "https://office.example.org/";

let world: World;

beforeEach(async () => {
  world = new World();
  await world.request("PUT", "/v1/services/sites", {
    title: "Sites",
    host: "basement",
    probes: [
      { id: "shop", title: "The shop does not open", url: shop, public: "Shop" },
      { id: "office", title: "The office does not open", url: office },
    ],
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

/** A new address each time, because visitors share a copy of the page for half a minute. */
let visits = 0;
const visit = async () => (await world.request("GET", `/?visit=${visits++}`, undefined, "")).text();

const daysWithOutage = (page: string) => /Days with an outage: (\d+)/.exec(page)?.[1];

describe("the status page", () => {
  it("shows an outage after five minutes, and keeps it once it is over", async () => {
    await world.run(1);
    expect(await visit()).toContain("Everything works");

    world.answers.set(shop, 500);
    await world.run(4);
    expect(await visit()).toContain("Everything works");

    await world.run(10);
    expect(await visit()).toContain("Shop does not work");

    world.answers.delete(shop);
    await world.run(1);
    const page = await visit();
    expect(page).toContain("Everything works");
    expect(page).toContain("for 14 min");
    expect(daysWithOutage(page)).toBe("1");
  });

  it("counts an outage that returns at once as one", async () => {
    world.answers.set(shop, 500);
    await world.run(10);
    world.answers.delete(shop);
    await world.run(3);
    world.answers.set(shop, 500);
    await world.run(10);
    world.answers.delete(shop);
    await world.run(1);

    expect((await visit()).match(/, for /g)).toHaveLength(1);
  });

  it("marks each day an outage touched", async () => {
    await world.run(1);
    world.answers.set(shop, 500);
    await world.run(12 * 60);

    expect(daysWithOutage(await visit())).toBe("2");
  });

  it("tells nobody what was not made public", async () => {
    world.answers.set(shop, 500);
    world.answers.set(office, 500);
    await world.run(10);
    const page = await visit();

    expect(page).toContain("Shop does not work");
    for (const secret of ["office", "Sites", "basement", "500", shop]) expect(page).not.toContain(secret);
  });

  it("does not say that all works once the checks have stopped", async () => {
    await world.run(1);
    vi.setSystemTime(Date.now() + 60 * 60_000);

    expect(await visit()).toContain("The checks have stopped");
  });
});
