const encoder = new TextEncoder();

/** May read everything and mute anything. The others only touch the services they defined. */
export const OPERATOR = "ops";

/** May read what is broken now, and nothing else. */
export const AGENTS = "agents";

/** Who sends a request with this Authorization header. */
export async function ownerOf(
  authorization: string | undefined,
  tokens: string,
): Promise<string | undefined> {
  const [, given] = /^Bearer (.+)$/.exec(authorization ?? "") ?? [];

  return given ? holderOf(given, tokens) : undefined;
}

/** Who holds this token. TOKENS maps each holder's name to its token. */
export async function holderOf(given: string, tokens: string): Promise<string | undefined> {
  const givenDigest = await digest(given);
  const holders = Object.entries(JSON.parse(tokens) as Record<string, string>);
  const digests = await Promise.all(holders.map(([, token]) => digest(token)));
  const index = digests.findIndex((known) => crypto.subtle.timingSafeEqual(known, givenDigest));

  return holders[index]?.[0];
}

const digest = (token: string) => crypto.subtle.digest("SHA-256", encoder.encode(token));
