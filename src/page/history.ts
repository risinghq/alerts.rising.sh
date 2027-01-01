import { DAYS_SHOWN, type Outage, type Site } from "../status/public-status";
import { DAY, HOUR, formatDuration, startOfDay } from "../time";

/** An outage day is short below an hour in all, and long from there on. */
export type DayState = "unknown" | "works" | "short" | "long";

interface BrokenSite {
  name: string;
  brokenFor: number;
}

export interface Day {
  start: number;
  state: DayState;
  /** The longest first. */
  broken: BrokenSite[];
}

export interface SiteHistory {
  site: Site;
  brokenSince?: number;
  /** Oldest first. The last one is today. */
  days: Day[];
  /** The share of the watched time in which it worked, from 0 to 1. */
  uptime: number;
}

export interface GroupHistory {
  name: string;
  sites: SiteHistory[];
  days: Day[];
  uptime: number;
}

/** What broke at one moment, as one line however many sites it took. */
export interface PastOutage {
  brokeAt: number;
  sites: string[];
  /** The longest of them. */
  lasted: number;
}

export function historyOf(site: Site, now: number): SiteHistory {
  const { name, outages, watchedSince } = site;
  const firstDay = startOfDay(now) - (DAYS_SHOWN - 1) * DAY;

  const days = Array.from({ length: DAYS_SHOWN }, (_, index): Day => {
    const start = firstDay + index * DAY;
    const brokenFor = brokenTime(outages, start, start + DAY, now);
    if (brokenFor > 0) return { start, state: stateOf(brokenFor), broken: [{ name, brokenFor }] };

    return { start, state: start + DAY <= watchedSince ? "unknown" : "works", broken: [] };
  });

  const watchedFrom = Math.max(firstDay, Math.min(watchedSince, ...outages.map(({ brokeAt }) => brokeAt)));
  const watched = Math.max(1, now - watchedFrom);

  return {
    site,
    brokenSince: outages.find(({ endedAt }) => endedAt === null)?.brokeAt,
    days,
    uptime: 1 - brokenTime(outages, watchedFrom, now, now) / watched,
  };
}

/** The biggest group first, and the sites of each by name. */
export function groupsOf(sites: Site[], now: number): GroupHistory[] {
  const sorted = sites.toSorted((one, other) => one.name.localeCompare(other.name));
  const histories = sorted.map((site) => historyOf(site, now));
  const byGroup = Map.groupBy(histories, ({ site }) => site.group);

  return [...byGroup]
    .map(([name, members]) => ({
      name,
      sites: members,
      days: members[0]!.days.map((_, index) => worstOf(members.map(({ days }) => days[index]!))),
      uptime: members.reduce((total, { uptime }) => total + uptime, 0) / members.length,
    }))
    .toSorted((one, other) => other.sites.length - one.sites.length || one.name.localeCompare(other.name));
}

/** Newest first. */
export function pastOutagesOf(sites: Site[]): PastOutage[] {
  const ended = sites.flatMap(({ name, outages }) =>
    outages.flatMap(({ brokeAt, endedAt }) =>
      endedAt === null ? [] : { name, brokeAt, lasted: endedAt - brokeAt },
    ),
  );

  return [...Map.groupBy(ended, ({ brokeAt }) => brokeAt)]
    .map(([brokeAt, together]) => ({
      brokeAt,
      sites: together.map(({ name }) => name).toSorted(),
      lasted: Math.max(...together.map(({ lasted }) => lasted)),
    }))
    .toSorted((one, other) => other.brokeAt - one.brokeAt);
}

/** Rounds down, so that only what never broke has 100%. */
export const formatShare = (share: number) =>
  share === 1 ? "100%" : `${(Math.floor(share * 10_000) / 100).toFixed(2)}%`;

/** "Movies", "Movies and Games", or "Movies, Games and 5 more". */
export function nameSome(names: string[]): string {
  const [first = "", second, ...rest] = names;
  if (second === undefined) return first;

  return rest.length === 0 ? `${first} and ${second}` : `${first}, ${second} and ${rest.length} more`;
}

export function describeDay({ state, broken }: Day): string {
  const [worst] = broken;
  if (state === "unknown") return "Not recorded";
  if (worst === undefined) return "No outage";

  const duration = formatDuration(worst.brokenFor);

  return `${nameSome(broken.map(({ name }) => name))}: ${broken.length > 1 ? "up to " : ""}${duration}`;
}

const stateOf = (brokenFor: number): DayState => (brokenFor < HOUR ? "short" : "long");

function worstOf(days: Day[]): Day {
  const { start } = days[0]!;
  const broken = days.flatMap((day) => day.broken).toSorted((one, other) => other.brokenFor - one.brokenFor);
  if (broken[0]) return { start, state: stateOf(broken[0].brokenFor), broken };

  return { start, state: days.every(({ state }) => state === "unknown") ? "unknown" : "works", broken };
}

/** How long it was broken between two times. */
function brokenTime(outages: Outage[], from: number, to: number, now: number): number {
  const overlaps = outages.map(({ brokeAt, endedAt }) =>
    Math.max(0, Math.min(to, endedAt ?? now) - Math.max(from, brokeAt)),
  );

  return overlaps.reduce((total, overlap) => total + overlap, 0);
}
