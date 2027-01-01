import { Show } from "solid-js";

import { formatTime } from "../../time";
import { type SiteHistory, formatShare } from "../history";
import { DayBars } from "./day-bars";
import styles from "./site-row.module.css";
import { StatusMark } from "./status-mark";

export function SiteRow(props: { history: SiteHistory }) {
  const site = () => props.history.site;
  const isBroken = () => props.history.brokenSince !== undefined;

  return (
    <li>
      <div class={styles.head}>
        <StatusMark mark={isBroken() ? "broken" : "works"} />
        <a class={styles.link} href={site().link}>
          {site().name}
        </a>
        <span class={styles.uptime}>{formatShare(props.history.uptime)}</span>
      </div>
      <Show when={props.history.brokenSince}>
        {(since) => <p class={styles.broken}>{`Does not work since ${formatTime(since())}`}</p>}
      </Show>
      <Show when={site().about}>
        <p class={styles.about}>{site().about}</p>
      </Show>
      <div class={styles.days}>
        <DayBars days={props.history.days} label={site().name} />
      </div>
    </li>
  );
}
