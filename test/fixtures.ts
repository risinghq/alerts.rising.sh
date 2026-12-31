import type { World } from "./world";

export const site = "https://school.example.org/health";
export const classroom = "https://classroom.example.org/health";

export const works = () => ({});
export const loggedOut = () => ({ problems: [{ id: "connection", title: "Not connected to WhatsApp" }] });

/** Three bots and a school on one computer, as on the day of the 20 mails. */
export async function addComputer(world: World, isOnline: () => boolean) {
  for (const bot of ["sam", "azumi", "assistant"]) {
    await world.addReporter(bot, "basement", () => (isOnline() ? {} : undefined));
  }

  await world.request("PUT", "/v1/services/school", {
    title: "School",
    host: "basement",
    probes: [
      { id: "site", title: "The site fails", url: site },
      { id: "classroom", title: "The classroom fails", url: classroom },
    ],
  });
}
