import { NotificationPreferencesRow } from "./db";

// Hourly checks email everyone at 9am in their own time zone. They're opt-in through an app setting
// because each run wakes the database: that's free on a fixed-price tier, but on the serverless
// free tier it would stop the database pausing and use up the monthly allowance.
const HOURLY = process.env.HOURLY_REMINDERS === "true";

// Without hourly checks there's one run a day at 13:00 UTC, which is 9am Atlantic Standard Time.
export const SCHEDULE = HOURLY ? "0 0 * * * *" : "0 0 13 * * *";

// Today's date for this user, and whether they still need today's check.
export function isDueForCheck(
  user: Pick<NotificationPreferencesRow, "lastSentLocalDate" | "sendHour" | "timeZone">,
  now: Date
): { runDate: string; due: boolean } {
  if (!HOURLY) {
    // Doesn't wait for 9am local: there's no later run to catch anyone west of Atlantic time. Uses
    // the UTC date because runs land near midnight in zones like Sydney, where a clock change
    // makes two runs in a row fall on the same local date.
    const runDate = now.toISOString().slice(0, 10);
    return { runDate, due: user.lastSentLocalDate !== runDate };
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: user.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const runDate = `${get("year")}-${get("month")}-${get("day")}`;
  // "At or after", so a missed 9am run is made up by the next one.
  return { runDate, due: Number(get("hour")) >= user.sendHour && user.lastSentLocalDate !== runDate };
}
