import type { Incident } from "../incidents/incidents";
import type { Issue } from "../issues/issues";
import type { Service } from "../checks/services";
import { HOUR, localDay, localHour } from "../time";

const SENT_AT_HOUR = 8;

const DAY = 24 * HOUR;

/** An incident that is younger was mailed too recently to repeat. */
const LASTING = 12 * HOUR;

export interface Digest {
  notes: { title: string; url?: string; lines: string[] }[];
  lasting: Incident[];
  repeated: Incident[];
  issues: Issue[];
}

export const isDigestDue = (lastDay: string, now: number): boolean =>
  localDay(now) !== lastDay && localHour(now) >= SENT_AT_HOUR;

/** What the operator should know today and no mail has said, or undefined on a good day. */
export function readDigest(
  services: Service[],
  incidents: Incident[],
  issues: Issue[],
  now: number,
): Digest | undefined {
  const notes = services
    .filter((service) => service.notes.length > 0)
    .map(({ title, url, notes: lines }) => ({ title, url, lines }));

  const lasting = incidents.filter(
    ({ closedAt, brokeAt }) => closedAt === undefined && now - brokeAt >= LASTING,
  );
  const repeated = incidents.filter(({ reopenedAt }) => reopenedAt !== undefined && now - reopenedAt < DAY);

  const isGoodDay = [notes, lasting, repeated, issues].every((found) => found.length === 0);

  return isGoodDay ? undefined : { notes, lasting, repeated, issues };
}
