import { type FailedAt, joinRecurring, remember } from "./recurrence";
import { type Clock, type Failure, type Service, failuresOf, findDownHosts } from "../checks/services";
import { HOUR, MINUTE } from "../time";

/** A deploy, a restart or a short network fault is over before this. */
const WAIT = 5 * MINUTE;

/** How long all must work before the incident is over. */
const STABLE = 10 * MINUTE;

/** Services need time to catch up after their host returns. Their problems hold back the recovery this long. */
const CATCH_UP = 30 * MINUTE;

/** Problems of one service that begin this close together have one cause. */
const TOGETHER = 30 * MINUTE;

/** A cause that returns within this time continues its last incident. */
const SAME_INCIDENT = 6 * HOUR;

/** How long a returned problem may last before the operator must hear that "works again" is no longer true. */
const TOLD_AGAIN_AFTER = 30 * MINUTE;

/** Problems that join an open incident wait this long after its last mail, to share the next one. */
const BETWEEN_MAILS = 10 * MINUTE;

/** The daily digest still needs an incident that ended. */
const KEPT = 24 * HOUR;

export type Cause = { host: string } | { service: string };

export interface Member extends Failure {
  clearedAt?: number;
  /** A mail has named it. */
  isTold?: boolean;
}

export interface Incident {
  id: string;
  cause: Cause;
  members: Member[];
  /** When the present outage began. */
  brokeAt: number;
  /** Since when nothing is wrong. The incident ends once that has lasted. */
  recoveringSince?: number;
  closedAt?: number;
  /** When the cause last returned after the incident had ended. */
  reopenedAt?: number;
  repeats: number;
  /** The last thing the operator read about it. */
  told: "nothing" | "broken" | "recovered";
  mailedAt?: number;
  /** The opening mail, which the later ones answer. */
  thread?: { messageId: string; subject: string };
}

export type MailKind = "opening" | "more" | "again" | "recovery";

export interface World {
  services: Service[];
  incidents: Incident[];
  /** What failed lately outside an incident. */
  failedAt: FailedAt;
  /** Hosts and services that open no incident now. */
  muted: Cause[];
}

export const causeKey = (cause: Cause): string =>
  "host" in cause ? `host:${cause.host}` : `service:${cause.service}`;

export const isOpen = ({ closedAt }: Incident) => closedAt === undefined;

export const isFailing = ({ clearedAt }: Member): boolean => clearedAt === undefined;

/** What still fails and no mail has named. */
export const untold = ({ members }: Incident): Member[] =>
  members.filter((member) => isFailing(member) && !member.isTold);

/** The incidents after one look at the world. docs/incidents.md has the rules. */
export function advance(world: World, clock: Clock): Pick<World, "incidents" | "failedAt"> {
  const failures = world.services.flatMap((service) => failuresOf(service, clock));
  const downHosts = findDownHosts(world.services, clock);

  const known = followKnown(world, failures, downHosts, clock.now);
  const held = heldKeys(known);
  const free = failures.filter((failure) => !held.has(failure.key) && !isMuted(failure, world.muted));
  const failedAt = remember(world.failedAt, free, clock.now);
  const dated = free.map((failure) => joinRecurring(failure, failedAt));

  return { incidents: openDue(known, dated, downHosts, clock.now), failedAt };
}

/** Which mail the operator is owed. It stays owed until `told` says it left. */
export function mailDue(incident: Incident, now: number): MailKind | undefined {
  if (!isOpen(incident)) return incident.told === "broken" ? "recovery" : undefined;
  if (incident.recoveringSince !== undefined) return undefined;
  if (incident.told === "nothing") return "opening";
  if (incident.told === "broken") return isMoreDue(incident, now) ? "more" : undefined;

  const isLasting = incident.reopenedAt !== undefined && now - incident.reopenedAt >= TOLD_AGAIN_AFTER;

  return isLasting ? "again" : undefined;
}

/** What fails on a host that is down is an effect, not news. */
function isMoreDue(incident: Incident, now: number): boolean {
  if ("host" in incident.cause || incident.mailedAt === undefined) return false;
  if (now - incident.mailedAt < BETWEEN_MAILS) return false;

  return untold(incident).some(({ since }) => now - since >= WAIT);
}

/** The incident once a mail about it has left. */
export function recordMail(incident: Incident, kind: MailKind, now: number): Incident {
  return {
    ...incident,
    members: incident.members.map((member) => (isFailing(member) ? { ...member, isTold: true } : member)),
    told: kind === "recovery" ? "recovered" : "broken",
    mailedAt: now,
  };
}

function followKnown(world: World, failures: Failure[], downHosts: Set<string>, now: number): Incident[] {
  const held = heldKeys(world.incidents);
  const isDefined = (member: Member) => world.services.some(({ id }) => id === member.service);

  return world.incidents.flatMap((known) => {
    if (!isOpen(known)) return now - known.closedAt! < KEPT ? [known] : [];

    // A service that was taken away is not broken.
    const current = { ...known, members: known.members.filter(isDefined) };
    const adopted = failures.filter((failure) => !held.has(failure.key) && belongsTo(current, failure));
    for (const { key } of adopted) held.add(key);

    const members = [...current.members.map((member) => follow(member, failures, now)), ...adopted];
    if (members.length === 0) return [];

    return settle({ ...current, members }, downHosts, now);
  });
}

function belongsTo({ cause, brokeAt }: Incident, failure: Failure): boolean {
  if ("host" in cause) return failure.host === cause.host;

  return failure.service === cause.service && failure.since <= brokeAt + TOGETHER;
}

function follow(member: Member, failures: Failure[], now: number): Member {
  const failure = failures.find(({ key }) => key === member.key);
  if (!failure) return { ...member, clearedAt: member.clearedAt ?? now };

  const { since, isTold, comesAndGoes } = member;

  return { ...failure, since, isTold, comesAndGoes };
}

/** Ends the incident once it is over. What still fails after a host returned goes on by itself. */
function settle(incident: Incident, downHosts: Set<string>, now: number): Incident[] {
  const { cause, members } = incident;
  const failing = members.filter(isFailing);
  const isBroken = "host" in cause ? downHosts.has(cause.host) : failing.length > 0;
  if (isBroken) return [{ ...incident, recoveringSince: undefined }];

  const recoveringSince = incident.recoveringSince ?? now;
  const quietFor = now - recoveringSince;
  const isOver = quietFor >= (failing.length > 0 ? CATCH_UP : STABLE);
  if (!isOver) return [{ ...incident, recoveringSince }];

  return [{ ...incident, recoveringSince, closedAt: now }, ...continueAlone(incident, failing, now)];
}

function continueAlone(ended: Incident, failing: Member[], now: number): Incident[] {
  const byService = Map.groupBy(failing, ({ service }) => service);
  // The recovery mail of the host names what still fails. Without that mail, nobody told of it.
  const isTold = ended.told === "broken";

  return [...byService].map(([service, members]) => ({
    id: crypto.randomUUID(),
    cause: { service },
    members: members.map((member) => ({ ...member, isTold })),
    brokeAt: startOf(members),
    repeats: 0,
    told: isTold ? "broken" : "nothing",
    ...(isTold && { thread: ended.thread, mailedAt: now }),
  }));
}

function openDue(known: Incident[], free: Failure[], downHosts: Set<string>, now: number): Incident[] {
  const causeOf = ({ host, service }: Failure): Cause =>
    host !== undefined && downHosts.has(host) ? { host } : { service };

  const groups = Map.groupBy(free, (failure) => causeKey(causeOf(failure)));
  const due = [...groups.values()].filter((group) => group.some(isLasting));

  return due.reduce((incidents, group) => openOne(incidents, causeOf(group[0]!), group, now), known);
}

export const isLasting = ({ since, confirmedAt }: Failure) => confirmedAt - since >= WAIT;

function openOne(incidents: Incident[], cause: Cause, members: Failure[], now: number): Incident[] {
  const previous = incidents.find((incident) => isReturn(incident, cause, members, now));
  const brokeAt = startOf(members);

  if (!previous) {
    return [...incidents, { id: crypto.randomUUID(), cause, members, brokeAt, repeats: 0, told: "nothing" }];
  }

  const { closedAt: _, recoveringSince: __, ...rest } = previous;
  const reopened = { ...rest, members, brokeAt, reopenedAt: now, repeats: previous.repeats + 1 };

  return incidents.map((incident) => (incident === previous ? reopened : incident));
}

function isReturn(incident: Incident, cause: Cause, failures: Failure[], now: number): boolean {
  if (isOpen(incident) || causeKey(incident.cause) !== causeKey(cause)) return false;
  if (now - incident.closedAt! > SAME_INCIDENT) return false;

  return "host" in cause || failures.some(({ key }) => incident.members.some((member) => member.key === key));
}

const startOf = (failures: Failure[]) => Math.min(...failures.map(({ since }) => since));

const heldKeys = (incidents: Incident[]) =>
  new Set(incidents.filter(isOpen).flatMap(({ members }) => members.map(({ key }) => key)));

const isMuted = ({ host, service }: Failure, muted: Cause[]) =>
  muted.some((cause) => ("host" in cause ? cause.host === host : cause.service === service));
