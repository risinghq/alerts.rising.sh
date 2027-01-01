import type { Digest } from "./digest";
import { type Incident, type MailKind, type Member, isFailing, untold } from "../incidents/incidents";
import { formatDuration, formatTime } from "../time";

export interface Mail {
  subject: string;
  text: string;
  /** The Message-ID of the mail this one answers. */
  answers?: string;
}

/** Gmail keeps mails in one conversation only while they share the subject. */
export function incidentMail(incident: Incident, kind: MailKind): Mail {
  const texts = { opening: openingText, more: moreText, again: againText, recovery: recoveryText };
  const text = texts[kind](incident);
  if (kind === "opening" || !incident.thread) return { subject: subjectOf(incident), text };

  return { subject: `Re: ${incident.thread.subject}`, text, answers: incident.thread.messageId };
}

function subjectOf({ cause, members }: Incident): string {
  if ("host" in cause) {
    const services = new Set(members.map(({ service }) => service)).size;

    return `${cause.host} does not respond: ${services} services affected`;
  }

  const [first] = members;

  return members.length === 1
    ? `${first!.serviceTitle}: ${first!.title}`
    : `${first!.serviceTitle}: ${members.length} problems`;
}

const openingText = (incident: Incident) =>
  paragraphs(
    "host" in incident.cause
      ? `Nothing on ${incident.cause.host} has reported since ${formatTime(incident.brokeAt)}. It is off or has no internet.`
      : `Something has failed since ${formatTime(incident.brokeAt)}.`,
    list(incident.members.filter(isFailing)),
    "host" in incident.cause
      ? "You get one more mail, when it works again."
      : "The next mail comes when it works again, or when more of it breaks.",
  );

const moreText = (incident: Incident) =>
  paragraphs(
    "More of it is broken now:",
    list(untold(incident)),
    "The next mail comes when all of it works again, or when more of it breaks.",
  );

const againText = (incident: Incident) =>
  paragraphs(
    `This is broken again, since ${formatTime(incident.brokeAt)}.`,
    list(incident.members.filter(isFailing)),
    "You get one more mail, when it works again.",
  );

function recoveryText({ members, brokeAt, recoveringSince }: Incident): string {
  const end = recoveringSince ?? brokeAt;
  const outage = `Works again since ${formatTime(end)}. It was broken for ${formatDuration(end - brokeAt)}, from ${formatTime(brokeAt)}.`;

  const stillFailing = members.filter(isFailing);
  if (stillFailing.length === 0) return outage;

  return paragraphs(
    outage,
    "Still broken:",
    list(stillFailing),
    "You get one more mail about these, when they work again.",
  );
}

/** One bad release can open many issues, and the first ones tell enough. */
const MOST_ISSUES = 20;

export function digestMail({ notes, lasting, repeated, issues }: Digest): Mail {
  const unlisted = issues.length - MOST_ISSUES;

  const sections = [
    section(
      "Still broken",
      lasting.map((incident) => `- ${subjectOf(incident)}, since ${formatTime(incident.brokeAt)}`),
    ),
    section(
      "Came back after it was fixed",
      repeated.map(
        (incident) =>
          `- ${subjectOf(incident)}: ${incident.repeats} times, last on ${formatTime(incident.reopenedAt!)}`,
      ),
    ),
    section("New errors in the code", [
      ...issues.slice(0, MOST_ISSUES).map(({ worker, title }) => `- ${worker}: ${title}`),
      ...(unlisted > 0 ? [`- and ${unlisted} more`] : []),
    ]),
    ...notes.map(({ title, url, lines }) =>
      section(title, [...lines.map((line) => `- ${line}`), ...(url ? [url] : [])]),
    ),
  ];

  return {
    subject: "Daily summary of the services",
    text: paragraphs(...sections.filter((text) => text !== "")),
  };
}

export const testMail = (title: string): Mail => ({
  subject: `${title}: test`,
  text: "This is a test. The alerts reach you.",
});

const list = (members: Member[]) => members.map(describe).join("\n");

function describe({ serviceTitle, title, detail, since, comesAndGoes, url }: Member): string {
  const pattern = comesAndGoes ? "comes and goes since" : "since";
  const lines = [`- ${serviceTitle}: ${title}, ${pattern} ${formatTime(since)}`, detail, url];

  return lines.filter((line) => line).join("\n  ");
}

const section = (heading: string, lines: string[]) =>
  lines.length === 0 ? "" : [`${heading}:`, ...lines].join("\n");

const paragraphs = (...parts: string[]) => parts.join("\n\n");
