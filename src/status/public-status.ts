/** How many days the page looks back, and how long an outage is kept for it. */
export const DAYS_SHOWN = 90;

/** What the definition of a probe says to the public. */
export interface Listing {
  name: string;
  group: string;
  link: string;
  about?: string;
}

export interface Outage {
  brokeAt: number;
  /** null while it goes on. */
  endedAt: number | null;
}

export interface Site extends Listing {
  /** Nothing is known about the time before. */
  watchedSince: number;
  /** Newest first. */
  outages: Outage[];
}

/** All that anyone may read. The page works out the rest from it. */
export interface PublicStatus {
  sites: Site[];
  readAt: number;
  checkedAt?: number;
  /** False when the checks have stopped, so the rest may be old. */
  isCurrent: boolean;
}
