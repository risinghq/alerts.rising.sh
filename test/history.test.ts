import { describe, expect, it } from "vitest";

import { describeDay, groupsOf, pastOutagesOf } from "../src/page/history";
import type { Outage, Site } from "../src/status/public-status";
import { DAY, HOUR, MINUTE, startOfDay } from "../src/time";

const now = Date.UTC(2026, 11, 31, 18, 0);
const today = startOfDay(now);

const site = (name: string, outages: Outage[] = [], watchedSince = now - 10 * DAY): Site => ({
  name,
  group: "Apps",
  link: `https://${name.toLowerCase()}.example.org/`,
  watchedSince,
  outages,
});

const brokenToday = (duration: number) => [{ brokeAt: today, endedAt: today + duration }];

const statesOf = (sites: Site[]) => groupsOf(sites, now)[0]!.days.map(({ state }) => state);

describe("the last 90 days", () => {
  it("marks each day an outage touched by how long it lasted that day", () => {
    const overMidnight = { brokeAt: today - 2 * HOUR, endedAt: today + 10 * MINUTE };

    expect(statesOf([site("Movies", [overMidnight])]).slice(-3)).toEqual(["works", "long", "short"]);
  });

  it("does not say that a site worked before it was watched", () => {
    const states = statesOf([site("Movies", [], today - DAY)]);

    expect(states.filter((state) => state === "works")).toHaveLength(2);
    expect(states[0]).toBe("unknown");
  });

  it("names every site of a group that broke on a day, the longest first", () => {
    const [group] = groupsOf(
      [site("Games", brokenToday(5 * MINUTE)), site("Movies", brokenToday(HOUR)), site("Talks")],
      now,
    );

    expect(describeDay(group!.days.at(-1)!)).toBe("Movies and Games: up to 1 h");
  });

  it("tells of sites that broke together as one outage", () => {
    const brokeAt = today - DAY;
    const sites = [
      site("Movies", [{ brokeAt, endedAt: brokeAt + HOUR }]),
      site("Games", [{ brokeAt, endedAt: brokeAt + 2 * HOUR }]),
      site("Talks", [{ brokeAt: today, endedAt: null }]),
    ];

    expect(pastOutagesOf(sites)).toEqual([{ brokeAt, sites: ["Games", "Movies"], lasted: 2 * HOUR }]);
  });
});
