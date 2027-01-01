import { getRequestEvent } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import type { PublicStatus } from "../status/public-status";
import type { PageLocals } from "./locals";

/** A GET, so that visitors can share one answer. */
export const readStatus = GET(async (): Promise<PublicStatus> => {
  "use server";

  const { publicStatus } = getRequestEvent()!.locals as PageLocals;

  return publicStatus();
});
