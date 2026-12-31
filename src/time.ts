export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;

const timeZone = "America/Lima";

const dayAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone,
});

// Swedish writes a date as 2026-12-31.
const day = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone });
const hour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone });

export const formatTime = (time: number): string => dayAndTime.format(time);

export const localDay = (time: number): string => day.format(time);

export const localHour = (time: number): number => Number(hour.format(time));

export function formatDuration(duration: number): string {
  const minutes = Math.max(1, Math.round(duration / MINUTE));
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;

  return `${Math.round(hours / 24)} days`;
}
