import { html, raw } from "hono/html";

import { DAYS_SHOWN, type DayState, type Outage, type PartStatus } from "./outages";
import styles from "./status-page.css?raw";
import { formatDuration, formatTime } from "./time";

export interface PublicStatus {
  parts: PartStatus[];
  /** The ones that ended, newest first. */
  outages: Outage[];
  checkedAt?: number;
  /** False when the checks have stopped, so the rest may be old. */
  isCurrent: boolean;
}

/** An outage of many parts at once must not bury the others. */
const MOST_OUTAGES = 50;

export function statusPage({ parts, outages, checkedAt, isCurrent }: PublicStatus) {
  const broken = parts.filter(({ brokenSince }) => brokenSince !== undefined);
  const working = parts.filter(({ brokenSince }) => brokenSince === undefined);
  const headline = isCurrent ? headlineOf(parts, broken) : "The checks have stopped";

  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${headline} · rising.sh status</title>
        <meta
          name="description"
          content="Which rising.sh sites work now, and their last ${DAYS_SHOWN} days."
        />
        <link rel="canonical" href="https://status.rising.sh/" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <style>
          ${raw(styles)}
        </style>
      </head>
      <body>
        <header><a class="brand" href="https://rising.sh">rising.sh</a></header>
        <main>
          <h1 class="${isCurrent && broken.length === 0 ? "headline" : "headline is-bad"}">${headline}</h1>
          <p class="note">${checkedLine(checkedAt, isCurrent)}</p>

          <h2 class="title">Last ${DAYS_SHOWN} days</h2>
          <p class="note">
            Each bar is a day, and the last one is today. Grey days were not recorded. The number is the share
            of time it worked.
          </p>
          <ul class="list">
            ${[...broken, ...working].map(partRow)}
          </ul>

          <h2 class="title">Past outages</h2>
          ${
            outages.length === 0
              ? html`<p class="note">None recorded.</p>`
              : html`<ul class="list">
                  ${outages.slice(0, MOST_OUTAGES).map(outageRow)}
                </ul>`
          }
        </main>
      </body>
    </html>`;
}

function headlineOf(parts: PartStatus[], broken: PartStatus[]): string {
  if (parts.length === 0) return "Nothing is listed yet";
  if (broken.length === 0) return "Everything works";
  if (broken.length === 1) return `${broken[0]!.name} does not work`;

  return `${broken.length} of ${parts.length} sites do not work`;
}

function checkedLine(checkedAt: number | undefined, isCurrent: boolean): string {
  if (checkedAt === undefined) return "No check has run yet.";

  const time = `${formatTime(checkedAt)}, Lima time`;

  return isCurrent
    ? `Checked each minute, last on ${time}. An outage shows after five minutes.`
    : `The last check was on ${time}. What follows may be out of date.`;
}

const partRow = ({ name, brokenSince, days, uptime }: PartStatus) => html`
  <li class="part">
    <span class="name">
      ${name}
      ${
        brokenSince === undefined
          ? ""
          : html`<span class="state">Does not work since ${formatTime(brokenSince)}</span>`
      }
    </span>
    ${dayBars(days)}
    <span class="figure">${formatShare(uptime)}</span>
  </li>
`;

const outageRow = ({ part, brokeAt, endedAt }: Outage) => html`
  <li class="outage">
    <span class="name">${part}</span>
    <span class="figure">${formatTime(brokeAt)}, for ${formatDuration(endedAt! - brokeAt)}</span>
  </li>
`;

/** One path for each state keeps a page of many rows small. */
function dayBars(days: DayState[]) {
  const pathOf = (state: DayState) =>
    days.map((day, index) => (day === state ? `M${index * 4} 0h3v1h-3z` : "")).join("");
  const broke = days.filter((day) => day === "broke").length;
  const label = broke === 0 ? "No day with an outage" : `Days with an outage: ${broke}`;

  return html`<svg
    class="days"
    viewBox="0 0 ${days.length * 4 - 1} 1"
    preserveAspectRatio="none"
    role="img"
    aria-label="${label}"
  >
    ${(["unknown", "works", "broke"] as const).map((state) => html`<path class="${state}" d="${pathOf(state)}" />`)}
  </svg>`;
}

/** Rounds down, so that only a part without an outage has 100%. */
const formatShare = (share: number) => `${Math.floor(share * 10_000) / 100}%`;
