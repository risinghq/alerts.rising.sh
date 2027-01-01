import { z } from "zod";

const name = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/);
const line = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\r\n]*$/, "must be one line");
const address = z.url({ protocol: /^https$/ }).max(500);

const hasDistinctIds = (items: { id: string }[]) => new Set(items.map(({ id }) => id)).size === items.length;
const distinct = { error: "ids must be distinct" };

const probe = z.strictObject({
  id: name,
  title: line,
  url: address,
  /** The one status that is good. Without it, each 2xx is. */
  status: z.int().min(200).max(599).optional(),
  /** What the body must contain. */
  text: line.optional(),
  /** Its name on the status page, which anyone can read. Without it, the page leaves it out. */
  public: line.optional(),
});

const problem = z.strictObject({
  id: z.string().regex(/^[\w.:@-]{1,128}$/),
  title: line,
  detail: z.string().trim().max(1000).optional(),
  url: address.optional(),
});

export const definitionBody = z.strictObject({
  title: line,
  host: name.optional(),
  url: address.optional(),
  /** How many seconds pass between two reports. Without it, silence means nothing. */
  reportsEvery: z.int().min(30).max(86_400).optional(),
  probes: z.array(probe).max(60).refine(hasDistinctIds, distinct).default([]),
});

export const reportBody = z.strictObject({
  problems: z.array(problem).max(100).refine(hasDistinctIds, distinct).default([]),
  notes: z.array(line).max(20).default([]),
});

export const muteBody = z.strictObject({
  minutes: z
    .int()
    .min(1)
    .max(7 * 24 * 60),
});

export const serviceName = name;

export type Definition = z.infer<typeof definitionBody>;
export type Report = z.infer<typeof reportBody>;
export type Problem = z.infer<typeof problem>;
export type Probe = z.infer<typeof probe>;
