import { DurableObject, exports } from "cloudflare:workers";

import { isDigestDue, readDigest } from "./digest";
import { type Cause, type Incident, advance, causeKey, mailDue, recordMail } from "./incidents";
import { type Issue, type IssueMessage, readIssue } from "./issues";
import { type Mail, digestMail, incidentMail, testMail } from "./mails";
import { DAYS_SHOWN, type Outage, type Part, brokenParts, publicNames, statusOf } from "./outages";
import { askAll } from "./probes";
import type { FailedAt } from "./recurrence";
import type { Definition, Report } from "./requests";
import { type ProbeResult, type Service, applyProbes, applyReport, define } from "./services";
import type { PublicStatus } from "./status-page";
import { DAY, HOUR, MINUTE, SECOND, localDay } from "./time";

/** Passes come each minute. After a longer pause, no silence before it counts. */
const LONGEST_PAUSE = 3 * MINUTE;

const HEALTHY_PASS_WITHIN = 5 * MINUTE;
const HEALTHY_MAIL_WITHIN = 15 * MINUTE;

/** A mail service that never answers must not stop the passes. */
const MAIL_LEAVES_WITHIN = 30 * SECOND;

const HISTORY_KEPT = 90 * 24 * HOUR;

/** Cloudflare never says that an error has ended, so one that is not heard again is over. */
const ISSUE_OPEN_FOR = 7 * 24 * HOUR;

const MAX_SERVICES = 200;

interface Progress {
  passedAt: number;
  watchingSince: number;
  digestDay: string;
  /** The last summary told every issue heard until then. */
  issuesToldAt?: number;
  /** Since when mails do not leave. */
  mailStuckSince?: number;
}

type Row = Record<string, SqlStorageValue>;

interface HeardIssue extends Issue, Row {
  heardAt: number;
}

interface Mute {
  cause: Cause;
  until: number;
}

export type Refusal = "unknown" | "forbidden" | "full";

const isRecent = (passedAt: number | undefined, now: number) =>
  passedAt !== undefined && now - passedAt <= HEALTHY_PASS_WITHIN;

export const watch = () => exports.Watch.getByName("main");

/**
 * The one object that knows every service and incident. Requests write only
 * services and mutes. Only a pass writes incidents, so a report that arrives
 * while a mail is on its way cannot undo what the pass decided.
 */
export class Watch extends DurableObject<Env> {
  private readonly store = this.ctx.storage.kv;
  private readonly sql = this.ctx.storage.sql;
  private passing?: Promise<void>;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.sql.exec("CREATE TABLE IF NOT EXISTS mails (sentAt INTEGER, subject TEXT, text TEXT)");
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS issues (id TEXT PRIMARY KEY, worker TEXT, title TEXT, heardAt INTEGER)",
    );
    this.sql.exec("CREATE TABLE IF NOT EXISTS parts (name TEXT PRIMARY KEY, since INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS outages (part TEXT, brokeAt INTEGER, endedAt INTEGER)");
  }

  define(id: string, owner: string, definition: Definition): Refusal | undefined {
    const known = this.service(id);
    if (known && known.owner !== owner) return "forbidden";
    if (!known && this.services().length >= MAX_SERVICES) return "full";

    this.save(define(id, owner, definition, known, Date.now()));
  }

  report(id: string, owner: string, report: Report): Refusal | undefined {
    return this.change(id, owner, (service) => this.save(applyReport(service, report, Date.now())));
  }

  remove(id: string, owner: string): Refusal | undefined {
    return this.change(id, owner, () => void this.store.delete(`service/${id}`));
  }

  async sendTest(id: string, owner: string): Promise<Refusal | undefined> {
    const service = this.service(id);
    if (!service) return "unknown";
    if (service.owner !== owner) return "forbidden";

    await this.send(testMail(service.title));
  }

  hearIssue(message: IssueMessage): void {
    const heard = readIssue(message);
    if (!heard) return;

    const { id, worker, title } = heard.issue;
    if (heard.isOpen)
      this.sql.exec("INSERT OR REPLACE INTO issues VALUES (?, ?, ?, ?)", id, worker, title, Date.now());
    else this.sql.exec("DELETE FROM issues WHERE id = ?", id);
  }

  mute(cause: Cause, minutes: number): void {
    this.store.put(`mute/${causeKey(cause)}`, { cause, until: Date.now() + minutes * MINUTE } satisfies Mute);
  }

  unmute(cause: Cause): void {
    this.store.delete(`mute/${causeKey(cause)}`);
  }

  status() {
    return { services: this.services(), incidents: this.incidents(), mutes: this.read<Mute>("mute/") };
  }

  /** What is broken now. */
  open() {
    return {
      incidents: this.incidents().filter(({ closedAt }) => closedAt === undefined),
      issues: this.issuesSince(Date.now() - ISSUE_OPEN_FOR),
    };
  }

  /** The mails that left, newest first. */
  history() {
    return this.sql
      .exec<{ sentAt: number; subject: string; text: string }>("SELECT * FROM mails ORDER BY sentAt DESC")
      .toArray();
  }

  /** All that anyone may read. Nothing of a probe leaves here but its public name. */
  publicStatus(): PublicStatus {
    const now = Date.now();
    const checkedAt = this.progress()?.passedAt;
    const names = publicNames(this.services());
    const outages = this.outages().filter(({ part }) => names.has(part));
    const parts = this.parts().filter(({ name }) => names.has(name));

    return {
      parts: parts.map((part) => statusOf(part, outages, now)),
      outages: outages.filter(({ endedAt }) => endedAt !== null),
      checkedAt,
      isCurrent: isRecent(checkedAt, now),
    };
  }

  isHealthy(): boolean {
    const now = Date.now();
    const progress = this.progress();
    if (!progress || !isRecent(progress.passedAt, now)) return false;

    return progress.mailStuckSince === undefined || now - progress.mailStuckSince <= HEALTHY_MAIL_WITHIN;
  }

  /** Looks at every service and sends what is due. Two passes at once would send a mail twice. */
  pass(): Promise<void> {
    this.passing ??= this.runPass().finally(() => (this.passing = undefined));

    return this.passing;
  }

  private async runPass(): Promise<void> {
    const results = await askAll(this.services().flatMap(({ probes }) => probes));

    const now = Date.now();
    const progress = this.startPass(now);
    const services = this.saveProbes(results, now);
    const incidents = this.saveIncidents(services, now, progress.watchingSince);
    this.saveOutages(services, incidents, now);

    const isMorning = isDigestDue(progress.digestDay, now);
    const [areMailed, isSummed] = await Promise.all([
      this.mailIncidents(incidents, now),
      isMorning ? this.mailDigest(services, incidents, progress.issuesToldAt ?? 0, now) : true,
    ]);
    const summary = isMorning && isSummed ? { digestDay: localDay(now), issuesToldAt: now } : undefined;

    this.store.put("progress", {
      ...progress,
      ...summary,
      mailStuckSince: areMailed && isSummed ? undefined : (progress.mailStuckSince ?? now),
    } satisfies Progress);
  }

  private startPass(now: number): Progress {
    const last = this.progress();
    const isContinuous = last !== undefined && now - last.passedAt <= LONGEST_PAUSE;

    return {
      digestDay: localDay(now),
      ...last,
      passedAt: now,
      watchingSince: isContinuous ? last.watchingSince : now,
    };
  }

  /** Reads the services again, because reports arrive while the probes wait. */
  private saveProbes(results: ProbeResult[], now: number): Service[] {
    return this.services().map((service) => {
      const probed = applyProbes(service, results, now);
      this.saveChanged(`service/${service.id}`, service, probed);

      return probed;
    });
  }

  private saveIncidents(services: Service[], now: number, watchingSince: number): Incident[] {
    const mutes = this.read<Mute>("mute/");
    for (const { cause, until } of mutes) if (until <= now) this.unmute(cause);

    const muted = mutes.filter(({ until }) => until > now).map(({ cause }) => cause);
    const before = this.incidents();
    const failedBefore = this.store.get<FailedAt>("failedAt") ?? {};
    const world = { services, incidents: before, failedAt: failedBefore, muted };
    const { incidents, failedAt } = advance(world, { now, watchingSince });

    const known = new Map(before.map((incident) => [incident.id, incident]));
    for (const incident of incidents) {
      this.saveChanged(`incident/${incident.id}`, known.get(incident.id), incident);
      known.delete(incident.id);
    }
    for (const id of known.keys()) this.store.delete(`incident/${id}`);
    this.saveChanged("failedAt", failedBefore, failedAt);

    return incidents;
  }

  /** Keeps what the status page shows. Incidents are forgotten after a day. */
  private saveOutages(services: Service[], incidents: Incident[], now: number): void {
    const known = new Set(this.parts().map(({ name }) => name));
    const added = [...publicNames(services)].filter((name) => !known.has(name));
    for (const name of added) this.sql.exec("INSERT INTO parts VALUES (?, ?)", name, now);

    const broken = brokenParts(services, incidents);
    const outages = this.outages();
    const ongoing = new Set(outages.filter(({ endedAt }) => endedAt === null).map(({ part }) => part));

    for (const part of ongoing) {
      if (!broken.has(part))
        this.sql.exec("UPDATE outages SET endedAt = ? WHERE part = ? AND endedAt IS NULL", now, part);
    }
    for (const [part, since] of broken) {
      if (!ongoing.has(part)) this.startOutage(part, since, outages);
    }

    const oldest = now - DAYS_SHOWN * DAY;
    if (outages.some(({ endedAt }) => endedAt !== null && endedAt < oldest))
      this.sql.exec("DELETE FROM outages WHERE endedAt < ?", oldest);
  }

  /** A problem that comes and goes is one outage, dated from its first failure. */
  private startOutage(part: string, since: number, outages: Outage[]): void {
    const last = outages.find((outage) => outage.part === part);
    if (last?.endedAt && last.endedAt >= since) {
      const { brokeAt } = last;
      this.sql.exec("UPDATE outages SET endedAt = NULL WHERE part = ? AND brokeAt = ?", part, brokeAt);

      return;
    }

    this.sql.exec("INSERT INTO outages VALUES (?, ?, NULL)", part, since);
  }

  private parts = () => this.sql.exec<Part & Row>("SELECT * FROM parts ORDER BY name").toArray();

  /** Newest first. */
  private outages = () =>
    this.sql.exec<Outage & Row>("SELECT * FROM outages ORDER BY brokeAt DESC, part").toArray();

  private async mailIncidents(incidents: Incident[], now: number): Promise<boolean> {
    const sending = incidents.map(async (incident) => {
      const kind = mailDue(incident, now);
      if (!kind) return true;

      const mail = incidentMail(incident, kind);
      const messageId = await this.attempt(mail);
      if (messageId === undefined) return false;

      const thread = incident.thread ?? { messageId, subject: mail.subject };
      this.store.put(`incident/${incident.id}`, { ...recordMail(incident, kind, now), thread });

      return true;
    });

    return (await Promise.all(sending)).every((isSettled) => isSettled);
  }

  private async mailDigest(
    services: Service[],
    incidents: Incident[],
    issuesToldAt: number,
    now: number,
  ): Promise<boolean> {
    this.sql.exec("DELETE FROM issues WHERE heardAt <= ?", now - ISSUE_OPEN_FOR);

    const digest = readDigest(services, incidents, this.issuesSince(issuesToldAt), now);
    if (!digest) return true;

    return (await this.attempt(digestMail(digest))) !== undefined;
  }

  private issuesSince(time: number): HeardIssue[] {
    return this.sql
      .exec<HeardIssue>("SELECT * FROM issues WHERE heardAt > ? ORDER BY worker, heardAt", time)
      .toArray();
  }

  /** Returns the Message-ID, or undefined for a mail that did not leave and stays due. */
  private async attempt(mail: Mail): Promise<string | undefined> {
    try {
      const messageId = await this.send(mail);
      console.log({ message: "mail sent", subject: mail.subject });

      return messageId;
    } catch (error) {
      console.error({ message: "mail not sent", subject: mail.subject, error: String(error) });

      return undefined;
    }
  }

  private async send(mail: Mail): Promise<string> {
    const { subject, text, answers } = mail;
    const thread = answers ? { "In-Reply-To": answers, References: answers } : undefined;

    const sending = this.env.MAIL.send({
      from: { name: "rising.sh alerts", email: this.env.SENDER },
      to: this.env.RECIPIENT,
      subject,
      text,
      headers: { "Auto-Submitted": "auto-generated", ...thread },
    });
    const { messageId } = await within(MAIL_LEAVES_WITHIN, sending);
    this.remember(mail, Date.now());

    return messageId;
  }

  private remember({ subject, text }: Mail, now: number): void {
    this.sql.exec("INSERT INTO mails VALUES (?, ?, ?)", now, subject, text);
    this.sql.exec("DELETE FROM mails WHERE sentAt < ?", now - HISTORY_KEPT);
  }

  private change(id: string, owner: string, apply: (service: Service) => void): Refusal | undefined {
    const service = this.service(id);
    if (!service) return "unknown";
    if (service.owner !== owner) return "forbidden";

    apply(service);
  }

  private service = (id: string) => this.store.get<Service>(`service/${id}`);
  private services = () => this.read<Service>("service/");
  private incidents = () => this.read<Incident>("incident/");
  private progress = () => this.store.get<Progress>("progress");

  private save = (service: Service) => this.store.put(`service/${service.id}`, service);

  /** Cloudflare bills each write, and most passes change nothing. */
  private saveChanged<T>(key: string, before: T | undefined, after: T): void {
    if (JSON.stringify(before) !== JSON.stringify(after)) this.store.put(key, after);
  }

  private read<T>(prefix: string): T[] {
    return Array.from(this.store.list<T>({ prefix }), ([, value]) => value);
  }
}

async function within<T>(duration: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lateness = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("No answer in time.")), duration);
  });

  return Promise.race([work, lateness]).finally(() => clearTimeout(timer));
}
