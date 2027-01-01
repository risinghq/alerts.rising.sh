import { DAY } from "../time";
import { type Issue, type IssueMessage, readIssue } from "./issues";

/** Cloudflare never says that an error has ended, so one that is not heard again is over. */
const OPEN_FOR = 7 * DAY;

interface HeardIssue extends Issue, Record<string, SqlStorageValue> {
  heardAt: number;
}

/** The errors Cloudflare told us of. Owns the table `issues`. */
export class IssueLog {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(
      "CREATE TABLE IF NOT EXISTS issues (id TEXT PRIMARY KEY, worker TEXT, title TEXT, heardAt INTEGER)",
    );
  }

  hear(message: IssueMessage, now: number): void {
    const heard = readIssue(message);
    if (!heard) return;

    const { id, worker, title } = heard.issue;
    if (heard.isOpen)
      this.sql.exec("INSERT OR REPLACE INTO issues VALUES (?, ?, ?, ?)", id, worker, title, now);
    else this.sql.exec("DELETE FROM issues WHERE id = ?", id);
  }

  open = (now: number) => this.heardSince(now - OPEN_FOR);

  heardSince(time: number): HeardIssue[] {
    return this.sql
      .exec<HeardIssue>("SELECT * FROM issues WHERE heardAt > ? ORDER BY worker, heardAt", time)
      .toArray();
  }

  forgetOld(now: number): void {
    this.sql.exec("DELETE FROM issues WHERE heardAt <= ?", now - OPEN_FOR);
  }
}
