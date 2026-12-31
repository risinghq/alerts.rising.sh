import type { Probe } from "./requests";
import type { ProbeResult } from "./services";
import { SECOND } from "./time";

const ANSWER_WITHIN = 10 * SECOND;

export async function ask(probe: Probe): Promise<ProbeResult> {
  try {
    const answer = await fetch(probe.url, { signal: AbortSignal.timeout(ANSWER_WITHIN), redirect: "manual" });
    await answer.body?.cancel();

    return answer.ok ? { probe } : { probe, failure: `It answered with status ${answer.status}.` };
  } catch (error) {
    const isLate = error instanceof Error && error.name === "TimeoutError";

    return { probe, failure: isLate ? "It did not answer within 10 seconds." : "The connection failed." };
  }
}
