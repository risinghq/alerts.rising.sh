import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { World } from "./world";

const shop = "https://shop.example.org/";
const office = "https://office.example.org/";

const listing = { name: "Shop", group: "Stores", link: shop, about: "Sells bread." };

let world: World;

beforeEach(async () => {
  world = new World();
  await world.request("PUT", "/v1/services/sites", {
    title: "Sites",
    host: "basement",
    probes: [
      { id: "shop", title: "The shop does not open", url: shop, listing },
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

describe("the status page", () => {
  it("shows an outage after five minutes, and keeps it once it is over", async () => {
    await world.run(1);
    expect(await visit()).toContain("All sites work");

    world.answers.set(shop, 500);
    await world.run(4);
    expect(await visit()).toContain("All sites work");

    await world.run(10);
    expect(await visit()).toContain("Shop does not work");

    world.answers.delete(shop);
    await world.run(1);
    const page = await visit();
    expect(page).toContain("All sites work");
    expect(page).toContain("for 14 min");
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

  it("describes a broken site without being asked", async () => {
    world.answers.set(shop, 500);
    await world.run(10);

    expect(await visit()).toContain("Sells bread.");
  });

  it("tells nobody what was not listed", async () => {
    world.answers.set(shop, 500);
    world.answers.set(office, 500);
    await world.run(10);
    const page = await visit();

    expect(page).toContain("Shop does not work");
    for (const secret of ["office", "basement", "does not open"]) expect(page).not.toContain(secret);
  });

  it("does not say that all works once the checks have stopped", async () => {
    await world.run(1);
    vi.setSystemTime(Date.now() + 60 * 60_000);

    expect(await visit()).toContain("The checks have stopped");
  });
});
