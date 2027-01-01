import styles from "./status-mark.module.css";

export type Mark = "works" | "broken" | "stale";

const shapes: Record<Mark, string> = {
  works: "M5 8.3 7.1 10.4 11 6",
  broken: "M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6",
  stale: "M8 4.6v4M8 11.2v.1",
};

/** The text beside it says the same, so a screen reader skips it. */
export function StatusMark(props: { mark: Mark }) {
  return (
    <svg class={[styles.mark, styles[props.mark]]} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" />
      <path d={shapes[props.mark]} />
    </svg>
  );
}
