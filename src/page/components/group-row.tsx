import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";

import { type GroupHistory, formatShare } from "../history";
import { DayBars } from "./day-bars";
import styles from "./group-row.module.css";
import { SiteRow } from "./site-row";
import { StatusMark } from "./status-mark";

export function GroupRow(props: { group: GroupHistory }) {
  const sitesId = createUniqueId();
  const hasBroken = createMemo(() => props.group.sites.some(({ brokenSince }) => brokenSince !== undefined));
  // It opens by itself when a site in it breaks, and then does as the visitor says.
  const [isOpen, setOpen] = createSignal(() => hasBroken());
  const count = () => props.group.sites.length;

  return (
    <section class={styles.group}>
      <h3>
        <button
          type="button"
          class={styles.toggle}
          aria-expanded={isOpen() ? "true" : "false"}
          aria-controls={sitesId}
          onClick={() => setOpen((open) => !open)}
        >
          <StatusMark mark={hasBroken() ? "broken" : "works"} />
          <span class={styles.name}>{props.group.name}</span>
          <span class={styles.count}>{count() === 1 ? "1 site" : `${count()} sites`}</span>
          <svg class={[styles.arrow, { [styles.open!]: isOpen() }]} viewBox="0 0 12 12" aria-hidden="true">
            <path d="M4.5 2.5 8 6l-3.5 3.5" />
          </svg>
          <span class={styles.uptime}>
            {formatShare(props.group.uptime)}
            <span class={styles.unit}> uptime</span>
          </span>
        </button>
      </h3>
      <Show when={!isOpen()}>
        <DayBars days={props.group.days} label={props.group.name} />
      </Show>
      <ul id={sitesId} class={styles.sites} hidden={!isOpen()}>
        <Show when={isOpen()}>
          <For each={props.group.sites} keyed={({ site }) => site.name}>
            {(history) => <SiteRow history={history()} />}
          </For>
        </Show>
      </ul>
    </section>
  );
}
