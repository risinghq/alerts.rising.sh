const encoder = new TextEncoder();

/** May read everything and mute anything. The others only touch the services they defined. */
export const OPERATOR = "ops";

/** Who holds this token. TOKENS maps each holder's name to its token. */
export async function ownerOf(
  authorization: string | undefined,
  tokens: string,
): Promise<string | undefined> {
  const [, given] = /^Bearer (.+)$/.exec(authorization ?? "") ?? [];
  if (!given) return undefined;

  const givenDigest = await digest(given);
  const holders = Object.entries(JSON.parse(tokens) as Record<string, string>);
  const digests = await Promise.all(holders.map(([, token]) => digest(token)));
  const index = digests.findIndex((known) => crypto.subtle.timingSafeEqual(known, givenDigest));

  return holders[index]?.[0];
}

const digest = (token: string) => crypto.subtle.digest("SHA-256", encoder.encode(token));
