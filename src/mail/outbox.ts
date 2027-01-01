import { DAY, SECOND } from "../time";
import type { Mail } from "./mails";

/** A mail service that never answers must not stop the passes. */
const LEAVES_WITHIN = 30 * SECOND;

const KEPT_FOR = 90 * DAY;

type SentMail = { sentAt: number; subject: string; text: string };

/** Sends the mails, and keeps what left. Owns the table `mails`. */
export class Outbox {
  constructor(
    private readonly sql: SqlStorage,
    private readonly env: Env,
  ) {
    sql.exec("CREATE TABLE IF NOT EXISTS mails (sentAt INTEGER, subject TEXT, text TEXT)");
  }

  /** Newest first. */
  sent = () => this.sql.exec<SentMail>("SELECT * FROM mails ORDER BY sentAt DESC").toArray();

  /** Returns the Message-ID, or undefined for a mail that did not leave and stays due. */
  async attempt(mail: Mail): Promise<string | undefined> {
    try {
      const messageId = await this.send(mail);
      console.log({ message: "mail sent", subject: mail.subject });

      return messageId;
    } catch (error) {
      console.error({ message: "mail not sent", subject: mail.subject, error: String(error) });

      return undefined;
    }
  }

  async send(mail: Mail): Promise<string> {
    const { subject, text, answers } = mail;
    const thread = answers ? { "In-Reply-To": answers, References: answers } : undefined;

    const sending = this.env.MAIL.send({
      from: { name: "rising.sh alerts", email: this.env.SENDER },
      to: this.env.RECIPIENT,
      subject,
      text,
      headers: { "Auto-Submitted": "auto-generated", ...thread },
    });
    const { messageId } = await within(LEAVES_WITHIN, sending);
    this.remember(mail, Date.now());

    return messageId;
  }

  private remember({ subject, text }: Mail, now: number): void {
    this.sql.exec("INSERT INTO mails VALUES (?, ?, ?)", now, subject, text);
    this.sql.exec("DELETE FROM mails WHERE sentAt < ?", now - KEPT_FOR);
  }
}

async function within<T>(duration: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lateness = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("No answer in time.")), duration);
  });

  return Promise.race([work, lateness]).finally(() => clearTimeout(timer));
}
