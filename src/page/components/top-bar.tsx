import styles from "./top-bar.module.css";

export function TopBar() {
  return (
    <header class={styles.bar}>
      <a class={styles.brand} href="https://rising.sh">
        rising.sh
      </a>
      <span class={styles.page}>Status</span>
    </header>
  );
}
