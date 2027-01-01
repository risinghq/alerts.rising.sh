import { For, Show, createMemo, createSignal } from "solid-js";

import type { Site } from "../../status/public-status";
import { formatDay, formatDuration, formatTime } from "../../time";
import { nameSome, pastOutagesOf } from "../history";
import styles from "./past-outages.module.css";

const SHOWN_FIRST = 5;

export function PastOutages(props: { sites: Site[] }) {
  const outages = createMemo(() => pastOutagesOf(props.sites));
  const [areAllShown, showAll] = createSignal(false);
  const shown = () => (areAllShown() ? outages() : outages().slice(0, SHOWN_FIRST));

  return (
    <section class={styles.card}>
      <h2 class={styles.title}>Past outages</h2>
      <Show when={outages().length > 0} fallback={<p class={styles.none}>{noneLine(props.sites)}</p>}>
        <ul>
          <For each={shown()} keyed={({ brokeAt }) => brokeAt}>
            {(outage) => (
              <li class={styles.outage}>
                <span class={styles.names}>{nameSome(outage().sites)}</span>
                <span class={styles.time}>
                  {`${formatTime(outage().brokeAt)}, for ${formatDuration(outage().lasted)}`}
                </span>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={shown().length < outages().length}>
        <button type="button" class={styles.more} onClick={() => showAll(true)}>
          {`Show all ${outages().length}`}
        </button>
      </Show>
    </section>
  );
}

function noneLine(sites: Site[]): string {
  if (sites.length === 0) return "None recorded.";

  return `None recorded since ${formatDay(Math.min(...sites.map(({ watchedSince }) => watchedSince)))}.`;
}
