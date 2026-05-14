import { DateTime } from "luxon";

export function isoWeekKeyFromDateTime(dt: DateTime): string {
  const w = dt.weekNumber;
  const y = dt.weekYear;
  return `${y}-W${String(w).padStart(2, "0")}`;
}

export function isSameMinuteInZone(params: {
  timezone: string;
  weekdayLuxon: number;
  hour: number;
  minute: number;
}): boolean {
  const now = DateTime.now().setZone(params.timezone);
  if (!now.isValid) return false;

  return (
    now.weekday === params.weekdayLuxon &&
    now.hour === params.hour &&
    now.minute === params.minute
  );
}

export function formatDurationSince(from: Date, to: Date): string {
  const ms = Math.max(0, to.getTime() - from.getTime());
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  if (days >= 14) return `${days} days`;
  if (days >= 7) return `${days} days (${Math.floor(days / 7)} week(s))`;
  if (days >= 1) return `${days} day(s) and ${hours} hour(s)`;
  return `${hours} hour(s)`;
}
