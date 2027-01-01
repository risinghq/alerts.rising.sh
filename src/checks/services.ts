import type { Definition, Probe, Problem, Report } from "./definition";
import { MINUTE, SECOND } from "../time";

interface Failing extends Problem {
  since: number;
}

export interface Service extends Definition {
  id: string;
  /** The holder of the token that defined it. Nobody else may change it. */
  owner: string;
  /** The last report, or the first definition while none came. */
  seenAt: number;
  reported: Failing[];
  probed: Failing[];
  notes: string[];
}

/** One thing that is wrong with one service. */
export interface Failure {
  /** Stays the same while the same thing is wrong. */
  key: string;
  service: string;
  serviceTitle: string;
  host?: string;
  title: string;
  detail?: string;
  url?: string;
  since: number;
  /** Until when it is known to fail. */
  confirmedAt: number;
  /** It fails often, never for long. */
  comesAndGoes?: boolean;
}

export interface Clock {
  now: number;
  /** When this service began to listen without a pause. Silence before it is its own fault. */
  watchingSince: number;
}

export interface ProbeResult {
  probe: Probe;
  /** Why it failed, or undefined when it answered well. */
  failure?: string;
}

export function define(
  id: string,
  owner: string,
  definition: Definition,
  known: Service | undefined,
  now: number,
): Service {
  const isProbed = (probe: string) => definition.probes.some(({ id: kept }) => kept === probe);

  return {
    ...definition,
    id,
    owner,
    seenAt: known?.seenAt ?? now,
    reported: known?.reported ?? [],
    probed: known?.probed.filter((failing) => isProbed(failing.id)) ?? [],
    notes: known?.notes ?? [],
  };
}

/** A report is all that is wrong now, so what it leaves out works. */
export function applyReport(service: Service, report: Report, now: number): Service {
  return {
    ...service,
    seenAt: now,
    reported: report.problems.map((problem) => ({
      ...problem,
      since: startOf(service.reported, problem.id, now),
    })),
    notes: report.notes,
  };
}

export function applyProbes(service: Service, results: ProbeResult[], now: number): Service {
  const isCurrent = ({ id, url }: Probe) =>
    service.probes.some((probe) => probe.id === id && probe.url === url);

  const probed = results
    .filter(({ probe, failure }) => failure !== undefined && isCurrent(probe))
    .map(({ probe, failure }) => ({
      ...probe,
      detail: failure,
      since: startOf(service.probed, probe.id, now),
    }));

  return { ...service, probed };
}

const startOf = (failing: Failing[], id: string, now: number) =>
  failing.find((known) => known.id === id)?.since ?? now;

/** Two missed reports and a minute, so that one lost request is no news. */
const patienceWith = (reportsEvery: number) => 2 * reportsEvery * SECOND + MINUTE;

const lastHeard = (service: Service, { watchingSince }: Clock) => Math.max(service.seenAt, watchingSince);

export const isSilent = (service: Service, clock: Clock): boolean =>
  service.reportsEvery !== undefined &&
  clock.now - lastHeard(service, clock) > patienceWith(service.reportsEvery);

/** A report holds until the next one is due. */
const standsUntil = ({ seenAt, reportsEvery }: Service, now: number) =>
  reportsEvery === undefined ? now : Math.min(now, seenAt + reportsEvery * SECOND);

export function failuresOf(service: Service, clock: Clock): Failure[] {
  const about = { service: service.id, serviceTitle: service.title, host: service.host };

  const probed = service.probed.map((failing) => ({
    ...about,
    ...failing,
    key: `${service.id}/probe/${failing.id}`,
    confirmedAt: clock.now,
  }));

  if (isSilent(service, clock)) {
    const silence = {
      ...about,
      key: `${service.id}/silence`,
      title: "Not running, or without internet",
      url: service.url,
      since: lastHeard(service, clock),
      confirmedAt: clock.now,
    };

    // What it reported before it went silent may have changed since.
    return [silence, ...probed];
  }

  const reported = service.reported.map((failing) => ({
    ...about,
    ...failing,
    key: `${service.id}/report/${failing.id}`,
    confirmedAt: standsUntil(service, clock.now),
  }));

  return [...reported, ...probed];
}

/**
 * The hosts nothing is heard from. It takes two silent services, because one
 * can also stop by itself, and no other that reported after them.
 */
export function findDownHosts(services: Service[], clock: Clock): Set<string> {
  const reporters = services.filter(
    ({ host, reportsEvery }) => host !== undefined && reportsEvery !== undefined,
  );
  const byHost = Map.groupBy(reporters, ({ host }) => host!);

  return new Set([...byHost].filter(([, onHost]) => isHostSilent(onHost, clock)).map(([host]) => host));
}

function isHostSilent(services: Service[], clock: Clock): boolean {
  const silent = services.filter((service) => isSilent(service, clock));
  if (silent.length < 2) return false;

  const wentSilentAt = Math.max(...silent.map(({ seenAt }) => seenAt));

  return services.every(({ seenAt }) => seenAt <= wentSilentAt + MINUTE);
}
