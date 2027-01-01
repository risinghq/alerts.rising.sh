import { z } from "zod";

/** The name in TOKENS of the secret that Cloudflare sends with each message. */
export const ISSUES_SENDER = "cloudflare";

/** An error in the code of a Worker, as Cloudflare Issues groups them. */
export interface Issue {
  id: string;
  worker: string;
  title: string;
}

const LONGEST_TITLE = 200;

/** How Cloudflare starts the title of a visitor that asks for /.env. That is no error of ours. */
const SCAN = "Potential vulnerability scan";

/** Cloudflare adds fields without notice, so unknown ones pass. Its test message has no `data`. */
export const issueMessage = z.object({
  data: z
    .object({
      issue: z.object({
        id: z.string().min(1).max(100),
        title: z.string().transform((title) => title.replace(/\s+/g, " ").slice(0, LONGEST_TITLE)),
        status: z.string(),
        services: z.array(z.object({ name: z.string() })).min(1),
      }),
    })
    .optional(),
});

export type IssueMessage = z.infer<typeof issueMessage>;

/** What a message changes: an issue that is open now, or one that no longer is. */
export function readIssue({ data }: IssueMessage): { issue: Issue; isOpen: boolean } | undefined {
  if (!data || data.issue.title.startsWith(SCAN)) return undefined;

  const { id, title, status, services } = data.issue;
  const worker = services.map(({ name }) => name).join(", ");

  return { issue: { id, worker, title }, isOpen: status === "ISSUE_STATUS_ACTIVE" };
}
