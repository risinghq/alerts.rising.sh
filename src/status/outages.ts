import type { Service } from "../checks/services";
import { type Incident, isFailing, isLasting, isOpen } from "../incidents/incidents";
import type { Listing } from "./public-status";

/** The sites by name. Probes that share a name are one site, and the first describes it. */
export function listedSites(services: Service[]): Map<string, Listing> {
  const listings = services.flatMap(({ probes }) => probes.flatMap(({ listing }) => listing ?? []));

  return new Map(listings.toReversed().map((listing) => [listing.name, listing]));
}

/** The listed sites that fail now and since when, by the rules of the mails, so that page and mail agree. */
export function brokenSites(services: Service[], incidents: Incident[]): Map<string, number> {
  const failing = incidents.filter(isOpen).flatMap(({ members }) => members.filter(isFailing));
  const failingSince = new Map(failing.filter(isLasting).map(({ key, since }) => [key, since]));

  const broken = new Map<string, number>();
  for (const { id, probes } of services) {
    for (const { id: probe, listing } of probes) {
      const since = failingSince.get(`${id}/probe/${probe}`);
      if (listing === undefined || since === undefined) continue;

      broken.set(listing.name, Math.min(since, broken.get(listing.name) ?? since));
    }
  }

  return broken;
}
