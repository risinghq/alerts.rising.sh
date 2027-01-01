import type { Failure } from "../checks/services";
import { HOUR } from "../time";

const WINDOW = HOUR;

/** This many failed passes in the window are a problem, though none of them lasted. */
const TOO_MANY = 15;

/** The recent passes in which each problem outside an incident failed. */
export type FailedAt = Record<string, number[]>;

export function remember(failedAt: FailedAt, failures: Failure[], now: number): FailedAt {
  const isRecent = (time: number) => now - time < WINDOW;
  const failing = new Set(failures.map(({ key }) => key));
  const keys = new Set([...Object.keys(failedAt), ...failing]);

  const recent = [...keys].map((key) => {
    const times = (failedAt[key] ?? []).filter(isRecent);

    return [key, failing.has(key) ? [...times, now] : times] as const;
  });

  return Object.fromEntries(recent.filter(([, times]) => times.length > 0));
}

/** Dates a problem that comes and goes from its first failure, so that it counts as lasting. */
export function joinRecurring(failure: Failure, failedAt: FailedAt): Failure {
  const times = failedAt[failure.key] ?? [];
  const [first] = times;
  if (first === undefined || times.length < TOO_MANY || failure.since <= first) return failure;

  return { ...failure, since: first, comesAndGoes: true };
}
