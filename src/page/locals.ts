import type { PublicStatus } from "../status/public-status";

/** What the Worker hands to the page with each request. */
export interface PageLocals {
  publicStatus(): Promise<PublicStatus>;
}
