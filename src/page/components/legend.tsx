import { For } from "solid-js";

import type { DayState } from "../history";
import styles from "./legend.module.css";

const meanings: [DayState, string][] = [
  ["works", "No outage"],
  ["short", "Under an hour"],
  ["long", "An hour or more"],
  ["unknown", "Not recorded"],
];

export function Legend() {
  return (
    <ul class={styles.legend}>
      <For each={meanings}>
        {([state, meaning]) => (
          <li class={styles.item}>
            <span class={[styles.swatch, styles[state]]} />
            {meaning}
          </li>
        )}
      </For>
    </ul>
  );
}
