import { DurableObject, exports } from "cloudflare:workers";

import type { Definition, Report } from "./checks/definition";
import { askAll } from "./checks/probes";
import { type ProbeResult, type Service, applyProbes, applyReport, define } from "./checks/services";
import { type Cause, type Incident, advance, causeKey, mailDue, recordMail } from "./incidents/incidents";
import type { FailedAt } from "./incidents/recurrence";
import { IssueLog } from "./issues/issue-log";
import type { IssueMessage } from "./issues/issues";
import { isDigestDue, readDigest } from "./mail/digest";
import { digestMail, incidentMail, testMail } from "./mail/mails";
import { Outbox } from "./mail/outbox";
import { OutageLog } from "./status/outage-log";
import { brokenSites, listedSites } from "./status/outages";
import type { PublicStatus } from "./status/public-status";
import { MINUTE, localDay } from "./time";

/** Passes come each minute. After a longer pause, no silence before it counts. */
const LONGEST_PAUSE = 3 * MINUTE;

const HEALTHY_PASS_WITHIN = 5 * MINUTE;
const HEALTHY_MAIL_WITHIN = 15 * MINUTE;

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
 * services, mutes and issues. Only a pass writes incidents, so a report that
 * arrives while a mail is on its way cannot undo what the pass decided.
 */
export class Watch extends DurableObject<Env> {
  private readonly store = this.ctx.storage.kv;
  private readonly outbox = new Outbox(this.ctx.storage.sql, this.env);
  private readonly issues = new IssueLog(this.ctx.storage.sql);
  private readonly outages = new OutageLog(this.ctx.storage.sql);
  private passing?: Promise<void>;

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

    await this.outbox.send(testMail(service.title));
  }

  hearIssue(message: IssueMessage): void {
    this.issues.hear(message, Date.now());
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
      issues: this.issues.open(Date.now()),
    };
  }

  /** The mails that left, newest first. */
  history() {
    return this.outbox.sent();
  }

  /** All that anyone may read. Nothing of a probe leaves here but its listing. */
  publicStatus(): PublicStatus {
    const readAt = Date.now();
    const checkedAt = this.progress()?.passedAt;

    return {
      sites: this.outages.sites(listedSites(this.services())),
      readAt,
      checkedAt,
      isCurrent: isRecent(checkedAt, readAt),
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
    this.outages.record(listedSites(services).keys(), brokenSites(services, incidents), now);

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

  private async mailIncidents(incidents: Incident[], now: number): Promise<boolean> {
    const sending = incidents.map(async (incident) => {
      const kind = mailDue(incident, now);
      if (!kind) return true;

      const mail = incidentMail(incident, kind);
      const messageId = await this.outbox.attempt(mail);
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
    this.issues.forgetOld(now);

    const digest = readDigest(services, incidents, this.issues.heardSince(issuesToldAt), now);
    if (!digest) return true;

    return (await this.outbox.attempt(digestMail(digest))) !== undefined;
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
