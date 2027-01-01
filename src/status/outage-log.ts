import { DAY } from "../time";
import { DAYS_SHOWN, type Listing, type Outage, type Site } from "./public-status";

type OutageRow = { part: string; brokeAt: number; endedAt: number | null };

/**
 * The outages of the listed sites. Incidents are forgotten after a day, and
 * the page looks further back. Owns the tables `parts` and `outages`.
 */
export class OutageLog {
  constructor(private readonly sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS parts (name TEXT PRIMARY KEY, since INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS outages (part TEXT, brokeAt INTEGER, endedAt INTEGER)");
  }

  /** Records what changed since the last pass. */
  record(listed: Iterable<string>, broken: Map<string, number>, now: number): void {
    const known = this.watchedSince();
    for (const name of listed) {
      if (!known.has(name)) this.sql.exec("INSERT INTO parts VALUES (?, ?)", name, now);
    }

    const rows = this.rows();
    const ongoing = new Set(rows.filter(({ endedAt }) => endedAt === null).map(({ part }) => part));
    for (const name of ongoing) if (!broken.has(name)) this.end(name, now);
    for (const [name, since] of broken) if (!ongoing.has(name)) this.start(name, since, rows);

    const oldest = now - DAYS_SHOWN * DAY;
    if (rows.some(({ endedAt }) => endedAt !== null && endedAt < oldest))
      this.sql.exec("DELETE FROM outages WHERE endedAt < ?", oldest);
  }

  /** The listed sites with their history. One that no pass has seen yet is left out. */
  sites(listed: Map<string, Listing>): Site[] {
    const watchedSince = this.watchedSince();
    const rows = Map.groupBy(this.rows(), ({ part }) => part);

    return [...listed.values()].flatMap((listing) => {
      const since = watchedSince.get(listing.name);
      if (since === undefined) return [];

      return { ...listing, watchedSince: since, outages: (rows.get(listing.name) ?? []).map(outageOf) };
    });
  }

  private end(name: string, now: number): void {
    this.sql.exec("UPDATE outages SET endedAt = ? WHERE part = ? AND endedAt IS NULL", now, name);
  }

  /** A problem that comes and goes is one outage, dated from its first failure. */
  private start(name: string, since: number, rows: OutageRow[]): void {
    const last = rows.find(({ part }) => part === name);
    if (last?.endedAt && last.endedAt >= since)
      this.sql.exec("UPDATE outages SET endedAt = NULL WHERE part = ? AND brokeAt = ?", name, last.brokeAt);
    else this.sql.exec("INSERT INTO outages VALUES (?, ?, NULL)", name, since);
  }

  private watchedSince(): Map<string, number> {
    const rows = this.sql.exec<{ name: string; since: number }>("SELECT * FROM parts").toArray();

    return new Map(rows.map(({ name, since }) => [name, since]));
  }

  /** Newest first. */
  private rows = () =>
    this.sql.exec<OutageRow>("SELECT * FROM outages ORDER BY brokeAt DESC, part").toArray();
}

const outageOf = ({ brokeAt, endedAt }: OutageRow): Outage => ({ brokeAt, endedAt });
