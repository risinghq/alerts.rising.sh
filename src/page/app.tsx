import { Errored, Loading, createMemo, onSettled, refresh } from "solid-js";

import type { PublicStatus } from "../status/public-status";
import { MINUTE } from "../time";
import styles from "./app.module.css";
import { Banner } from "./components/banner";
import { PastOutages } from "./components/past-outages";
import { SiteGroups } from "./components/site-groups";
import { TopBar } from "./components/top-bar";
import { readStatus } from "./read-status";
import "./styles.css";

export default function App() {
  return (
    <main class={styles.page}>
      <TopBar />
      <Errored fallback={<p class={styles.failure}>The status could not be read. Reload the page.</p>}>
        <Loading>
          <Status />
        </Loading>
      </Errored>
    </main>
  );
}

function Status() {
  const status = createMemo(readOrKeep);

  onSettled(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh(status);
    }, MINUTE);

    return () => clearInterval(timer);
  });

  return (
    <>
      <Banner status={status()} />
      <SiteGroups sites={status().sites} now={status().readAt} />
      <PastOutages sites={status().sites} />
    </>
  );
}

/** A visitor whose connection drops keeps what was read last, with its time. */
async function readOrKeep(last?: PublicStatus): Promise<PublicStatus> {
  try {
    return await readStatus();
  } catch (error) {
    if (last === undefined) throw error;

    return last;
  }
}
