import type { Probe } from "./requests";
import type { ProbeResult } from "./services";
import { SECOND } from "./time";

const ANSWER_WITHIN = 10 * SECOND;

/** A Worker opens this many connections at once. One that waits for its turn must not run out of time. */
const AT_ONCE = 6;

export async function askAll(probes: Probe[]): Promise<ProbeResult[]> {
  const waiting = probes.values();
  const results: ProbeResult[] = [];

  const askInTurn = async () => {
    for (const probe of waiting) results.push(await ask(probe));
  };
  await Promise.all(Array.from({ length: AT_ONCE }, askInTurn));

  return results;
}

async function ask(probe: Probe): Promise<ProbeResult> {
  try {
    const answer = await fetch(probe.url, { signal: AbortSignal.timeout(ANSWER_WITHIN), redirect: "manual" });
    await answer.body?.cancel();

    return answer.ok ? { probe } : { probe, failure: `It answered with status ${answer.status}.` };
  } catch (error) {
    const isLate = error instanceof Error && error.name === "TimeoutError";

    return { probe, failure: isLate ? "It did not answer within 10 seconds." : "The connection failed." };
  }
}
