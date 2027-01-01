import { type Incident, isFailing, isLasting, isOpen } from "./incidents";
import type { Service } from "./services";
import { DAY, startOfDay } from "./time";

export const DAYS_SHOWN = 90;

/** What the public page calls a part: one name for one probe or more. */
export interface Part {
  name: string;
  /** Since when it is watched. Nothing is known about the days before. */
  since: number;
}

export interface Outage {
  part: string;
  brokeAt: number;
  /** null while it goes on. */
  endedAt: number | null;
}

export type DayState = "works" | "broke" | "unknown";

export interface PartStatus {
  name: string;
  brokenSince?: number;
  /** Oldest first. The last one is today. */
  days: DayState[];
  /** The share of the watched time in which it worked, from 0 to 1. */
  uptime: number;
}

export const publicNames = (services: Service[]): Set<string> =>
  new Set(services.flatMap(({ probes }) => probes.flatMap(({ public: name }) => name ?? [])));

/** The public parts that fail now, by the rules of the mails, so that page and mail agree. */
export function brokenParts(services: Service[], incidents: Incident[]): Map<string, number> {
  const failing = incidents.filter(isOpen).flatMap(({ members }) => members.filter(isFailing));
  const failingSince = new Map(failing.filter(isLasting).map(({ key, since }) => [key, since]));

  const broken = new Map<string, number>();
  for (const { id, probes } of services) {
    for (const { id: probe, public: name } of probes) {
      const since = failingSince.get(`${id}/probe/${probe}`);
      if (name === undefined || since === undefined) continue;

      broken.set(name, Math.min(since, broken.get(name) ?? since));
    }
  }

  return broken;
}

export function statusOf(part: Part, outages: Outage[], now: number): PartStatus {
  const own = outages.filter((outage) => outage.part === part.name);
  const today = startOfDay(now);
  const firstDay = today - (DAYS_SHOWN - 1) * DAY;

  const days = Array.from({ length: DAYS_SHOWN }, (_, index) => {
    const from = firstDay + index * DAY;
    if (brokenTime(own, from, from + DAY, now) > 0) return "broke";

    return from + DAY <= part.since ? "unknown" : "works";
  });

  const watchedFrom = Math.max(firstDay, Math.min(part.since, ...own.map(({ brokeAt }) => brokeAt)));
  const watched = Math.max(1, now - watchedFrom);

  return {
    name: part.name,
    brokenSince: own.find(({ endedAt }) => endedAt === null)?.brokeAt,
    days,
    uptime: 1 - brokenTime(own, watchedFrom, now, now) / watched,
  };
}

/** How long it was broken between two times. */
function brokenTime(outages: Outage[], from: number, to: number, now: number): number {
  const overlaps = outages.map(({ brokeAt, endedAt }) =>
    Math.max(0, Math.min(to, endedAt ?? now) - Math.max(from, brokeAt)),
  );

  return overlaps.reduce((total, overlap) => total + overlap, 0);
}
