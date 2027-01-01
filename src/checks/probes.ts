import type { Probe } from "./definition";
import type { ProbeResult } from "./services";
import { SECOND } from "../time";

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

async function judge(answer: Response, { status, text }: Probe): Promise<string | undefined> {
  const isGood = status === undefined ? answer.ok : answer.status === status;
  if (isGood && text !== undefined) {
    return (await answer.text()).includes(text) ? undefined : `The answer does not contain "${text}".`;
  }
  await answer.body?.cancel();

  return isGood ? undefined : `It answered with status ${answer.status}.`;
}

async function ask(probe: Probe): Promise<ProbeResult> {
  try {
    const answer = await fetch(probe.url, { signal: AbortSignal.timeout(ANSWER_WITHIN), redirect: "manual" });

    return { probe, failure: await judge(answer, probe) };
  } catch (error) {
    const isLate = error instanceof Error && error.name === "TimeoutError";

    return { probe, failure: isLate ? "It did not answer within 10 seconds." : "The connection failed." };
  }
}
