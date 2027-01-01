import { For, Show, createSignal } from "solid-js";

import { formatDay } from "../../time";
import { type Day, describeDay } from "../history";
import styles from "./day-bars.module.css";

/** One stop for the keyboard, where the arrows move from day to day. */
export function DayBars(props: { days: Day[]; label: string }) {
  const [chosen, setChosen] = createSignal<number>();
  const last = () => props.days.length - 1;
  const textOf = (index: number) => {
    const day = props.days[index]!;

    return `${formatDay(day.start)}. ${describeDay(day)}`;
  };

  const choose = (index: number) => setChosen(Math.max(0, Math.min(last(), index)));

  const chooseUnder = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    choose(Math.floor(((event.clientX - left) / width) * props.days.length));
  };

  const chooseByKey = (event: KeyboardEvent) => {
    const from = chosen() ?? last();
    const targets: Record<string, number | undefined> = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last(),
    };
    const target = targets[event.key];
    if (event.key === "Escape") setChosen(undefined);
    if (target === undefined) return;

    event.preventDefault();
    choose(target);
  };

  return (
    <div
      class={styles.days}
      role="slider"
      tabindex="0"
      aria-label={`${props.label}, day by day`}
      aria-valuemin={0}
      aria-valuemax={last()}
      aria-valuenow={chosen() ?? last()}
      aria-valuetext={textOf(chosen() ?? last())}
      onPointerMove={chooseUnder}
      onPointerDown={chooseUnder}
      onPointerLeave={(event) => event.pointerType === "mouse" && setChosen(undefined)}
      onKeyDown={chooseByKey}
      onFocusOut={() => setChosen(undefined)}
    >
      <For each={props.days} keyed={({ start }) => start}>
        {(day, index) => (
          <span class={[styles.day, styles[day().state], { [styles.chosen!]: chosen() === index() }]} />
        )}
      </For>
      <Show when={chosen() !== undefined}>
        <div class={styles.tip} style={{ "--at": chosen()! / last() }} aria-hidden="true">
          <strong class={styles.date}>{formatDay(props.days[chosen()!]!.start)}</strong>
          <span>{describeDay(props.days[chosen()!]!)}</span>
        </div>
      </Show>
    </div>
  );
}
