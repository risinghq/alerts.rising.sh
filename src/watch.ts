import { DurableObject, exports } from "cloudflare:workers";

import { isDigestDue, readDigest } from "./digest";
import { type Cause, type Incident, advance, causeKey, mailDue } from "./incidents";
import { type Mail, digestMail, incidentMail, testMail } from "./mails";
import { ask } from "./probes";
import type { Definition, Report } from "./requests";
import { type ProbeResult, type Service, applyProbes, applyReport, define } from "./services";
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
  /** Since when mails do not leave. */
  mailStuckSince?: number;
}

interface Mute {
  cause: Cause;
  until: number;
}

export type Refusal = "unknown" | "forbidden" | "full";

export const watch = () => exports.Watch.getByName("main");

/**
 * The one object that knows every service and incident. Requests write only
 * services and mutes. Only a pass writes incidents, so a report that arrives
 * while a mail is on its way cannot undo what the pass decided.
 */
export class Watch extends DurableObject<Env> {
  private readonly store = this.ctx.storage.kv;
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

    await this.send(testMail(service.title));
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

  isHealthy(): boolean {
    const now = Date.now();
    const progress = this.progress();
    if (!progress || now - progress.passedAt > HEALTHY_PASS_WITHIN) return false;

    return progress.mailStuckSince === undefined || now - progress.mailStuckSince <= HEALTHY_MAIL_WITHIN;
  }

  /** Looks at every service and sends what is due. Two passes at once would send a mail twice. */
  pass(): Promise<void> {
    this.passing ??= this.runPass().finally(() => (this.passing = undefined));

    return this.passing;
  }

  private async runPass(): Promise<void> {
    const results = await Promise.all(this.services().flatMap(({ probes }) => probes.map(ask)));

    const now = Date.now();
    const progress = this.startPass(now);
    this.saveProbes(results, now);
    this.saveIncidents(now, progress.watchingSince);

    const sent = [...(await this.mailIncidents(now)), await this.mailDigest(progress, now)];
    this.finishPass(
      sent.every((isSent) => isSent),
      now,
    );
  }

  private startPass(now: number): Progress {
    const last = this.progress();
    const isContinuous = last !== undefined && now - last.passedAt <= LONGEST_PAUSE;

    const progress = {
      digestDay: localDay(now),
      ...last,
      passedAt: now,
      watchingSince: isContinuous ? last.watchingSince : now,
    };
    this.store.put("progress", progress);

    return progress;
  }

  private finishPass(areSent: boolean, now: number): void {
    const progress = this.progress()!;
    this.store.put("progress", {
      ...progress,
      mailStuckSince: areSent ? undefined : (progress.mailStuckSince ?? now),
    });
  }

  private saveProbes(results: ProbeResult[], now: number): void {
    for (const service of this.services()) {
      if (service.probes.length === 0) continue;

      const own = results.filter(({ probe }) => service.probes.some(({ url }) => url === probe.url));
      this.save(applyProbes(service, own, now));
    }
  }

  private saveIncidents(now: number, watchingSince: number): void {
    const mutes = this.read<Mute>("mute/");
    const muted = mutes.filter(({ until }) => until > now).map(({ cause }) => cause);
    const before = this.incidents();
    const after = advance({ services: this.services(), incidents: before, muted }, { now, watchingSince });

    for (const { id } of before) {
      if (!after.some((incident) => incident.id === id)) this.store.delete(`incident/${id}`);
    }
    for (const incident of after) this.store.put(`incident/${incident.id}`, incident);
    for (const { cause, until } of mutes) if (until <= now) this.unmute(cause);
  }

  private async mailIncidents(now: number): Promise<boolean[]> {
    const due = this.incidents().flatMap((incident) => {
      const kind = mailDue(incident, now);

      return kind ? [{ incident, kind }] : [];
    });

    return Promise.all(
      due.map(({ incident, kind }) =>
        this.attempt(incidentMail(incident, kind), (messageId, { subject }) => {
          const told = kind === "recovery" ? "recovered" : "broken";
          const thread = incident.thread ?? { messageId, subject };
          this.store.put(`incident/${incident.id}`, { ...incident, told, thread } satisfies Incident);
        }),
      ),
    );
  }

  private async mailDigest({ digestDay }: Progress, now: number): Promise<boolean> {
    if (!isDigestDue(digestDay, now)) return true;

    const settle = () => this.store.put("progress", { ...this.progress()!, digestDay: localDay(now) });
    const digest = readDigest(this.services(), this.incidents(), now);
    if (digest) return this.attempt(digestMail(digest), settle);

    settle();

    return true;
  }

  /** Records a mail only once it left, so one that fails stays due for the next pass. */
  private async attempt(mail: Mail, record: (messageId: string, mail: Mail) => void): Promise<boolean> {
    try {
      record(await this.send(mail), mail);
      console.log({ message: "mail sent", subject: mail.subject });

      return true;
    } catch (error) {
      console.error({ message: "mail not sent", subject: mail.subject, error: String(error) });

      return false;
    }
  }

  private async send({ subject, text, answers }: Mail): Promise<string> {
    const thread = answers ? { "In-Reply-To": answers, References: answers } : undefined;

    const { messageId } = await this.env.MAIL.send({
      from: { name: "rising.sh alerts", email: this.env.SENDER },
      to: this.env.RECIPIENT,
      subject,
      text,
      headers: { "Auto-Submitted": "auto-generated", ...thread },
    });

    return messageId;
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

  private read<T>(prefix: string): T[] {
    return Array.from(this.store.list<T>({ prefix }), ([, value]) => value);
  }
}
