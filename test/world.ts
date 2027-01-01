import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";

import worker from "../src/index";
import { MINUTE } from "../src/time";

interface SentMail {
  subject: string;
  text: string;
  headers: Record<string, string>;
}

interface Report {
  problems?: { id: string; title: string; detail?: string }[];
  notes?: string[];
}

const start = Date.UTC(2026, 11, 31, 18, 0);

/** The Worker with a clock the test moves, and the mail and the internet replaced. */
export class World {
  readonly mails: SentMail[] = [];
  /** The answer of each probed address. One that is not here answers 200. */
  readonly answers = new Map<string, number | "unreachable">();
  /** The body of each address that has one. */
  readonly pages = new Map<string, string>();
  isMailDown = false;
  isMailHanging = false;

  private readonly reporters = new Map<string, () => Report | undefined>();

  constructor() {
    vi.useFakeTimers({ toFake: ["Date"], now: start });

    vi.spyOn(env.MAIL, "send").mockImplementation(async (mail) => {
      if (this.isMailDown) throw new Error("E_RATE_LIMIT_EXCEEDED");
      if (this.isMailHanging) await new Promise(() => {});
      this.mails.push(mail as unknown as SentMail);

      return { messageId: `<mail-${this.mails.length}@example.org>` };
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
      const answer = this.answers.get(String(address)) ?? 200;
      if (answer === "unreachable") throw new TypeError("connection refused");

      return new Response(this.pages.get(String(address)) ?? "", { status: answer });
    });
  }

  get subjects(): string[] {
    return this.mails.map(({ subject }) => subject);
  }

  request(method: string, path: string, body?: unknown, token = "bots-token"): Promise<Response> {
    return this.ask(method, path, { Authorization: `Bearer ${token}` }, body);
  }

  /** Sends a message the way Cloudflare does. */
  hearIssue(message: unknown, secret = "cloudflare-secret"): Promise<Response> {
    return this.ask("POST", "/issues", { "cf-webhook-auth": secret }, message);
  }

  private async ask(
    method: string,
    path: string,
    headers: Record<string, string>,
    body: unknown,
  ): Promise<Response> {
    const request = new Request<unknown, IncomingRequestCfProperties>(`https://alerts.example.org${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const context = createExecutionContext();
    const response = await worker.fetch(request, env, context);
    await waitOnExecutionContext(context);

    return response;
  }

  /** Defines a service that reports each minute while `report` returns something. */
  async addReporter(id: string, host: string | undefined, report: () => Report | undefined): Promise<void> {
    const title = id[0]!.toUpperCase() + id.slice(1);
    await this.request("PUT", `/v1/services/${id}`, { title, host, reportsEvery: 60 });
    this.reporters.set(id, report);
  }

  async pass(): Promise<void> {
    await worker.scheduled();
  }

  async run(minutes: number): Promise<void> {
    for (let minute = 0; minute < minutes; minute++) {
      vi.setSystemTime(Date.now() + MINUTE);

      for (const [id, report] of this.reporters) {
        const body = report();
        if (body) await this.request("PUT", `/v1/services/${id}/report`, body);
      }

      await this.pass();
    }
  }
}
