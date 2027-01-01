import { For } from "solid-js";

import { DAYS_SHOWN, type Site } from "../../status/public-status";
import { groupsOf } from "../history";
import { GroupRow } from "./group-row";
import { Legend } from "./legend";
import styles from "./site-groups.module.css";

export function SiteGroups(props: { sites: Site[]; now: number }) {
  return (
    <section class={styles.card}>
      <div class={styles.head}>
        <h2>Sites</h2>
        <span class={styles.range}>{`Last ${DAYS_SHOWN} days`}</span>
      </div>
      {/* Keyed by name, so that an open group stays open when the status is read again. */}
      <For each={groupsOf(props.sites, props.now)} keyed={({ name }) => name}>
        {(group) => <GroupRow group={group()} />}
      </For>
      <Legend />
    </section>
  );
}
