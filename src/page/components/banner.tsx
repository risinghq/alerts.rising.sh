import { Title } from "@solidjs/meta";
import { For, Show } from "solid-js";

import type { PublicStatus } from "../../status/public-status";
import { formatDuration, formatTime } from "../../time";
import styles from "./banner.module.css";
import { type Mark, StatusMark } from "./status-mark";

export function Banner(props: { status: PublicStatus }) {
  const broken = () =>
    props.status.sites.flatMap(({ name, outages }) => {
      const ongoing = outages.find(({ endedAt }) => endedAt === null);

      return ongoing ? { name, since: ongoing.brokeAt } : [];
    });
  const mark = (): Mark => {
    if (!props.status.isCurrent) return "stale";

    return broken().length > 0 ? "broken" : "works";
  };
  const headline = () => headlineOf(props.status, broken());

  return (
    <section class={[styles.banner, styles[mark()]]} aria-live="polite">
      <Title>{`${headline()} · rising.sh status`}</Title>
      <div class={styles.head}>
        <StatusMark mark={mark()} />
        <h1>{headline()}</h1>
      </div>
      <div class={styles.body}>
        <Show when={broken().length > 0}>
          <ul class={styles.list}>
            <For each={broken()}>
              {({ name, since }) => (
                <li class={styles.site}>
                  <span class={styles.name}>{name}</span>
                  <span>{`since ${formatTime(since)}, ${formatDuration(props.status.readAt - since)}`}</span>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <p class={styles.checked}>{checkedLine(props.status)}</p>
      </div>
    </section>
  );
}

function headlineOf({ sites, isCurrent }: PublicStatus, broken: { name: string }[]): string {
  if (!isCurrent) return "The checks have stopped";
  if (sites.length === 0) return "Nothing is listed yet";
  if (broken.length === 0) return "All sites work";

  return broken.length === 1
    ? `${broken[0]!.name} does not work`
    : `${broken.length} of ${sites.length} sites do not work`;
}

function checkedLine({ checkedAt, isCurrent }: PublicStatus): string {
  if (checkedAt === undefined) return "No check has run yet.";

  const time = `${formatTime(checkedAt)}, Lima time`;

  return isCurrent
    ? `Checked each minute, last on ${time}. An outage shows after five minutes.`
    : `The last check was on ${time}. What follows may be out of date.`;
}
