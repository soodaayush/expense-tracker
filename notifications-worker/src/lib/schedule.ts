import { NotificationPreferencesRow } from "./db";

// Once a day at 13:00 UTC, which is 9am Atlantic Standard Time (10am during daylight time).
// Every run wakes the serverless database and keeps it awake for its auto-pause delay, so extra
// runs to hit 9am in each time zone would eat the free monthly allowance.
// NotificationsPage shows users their local equivalent, so keep SEND_HOUR_UTC there in sync.
export const DAILY_SCHEDULE = "0 0 13 * * *";

// Deliberately doesn't wait for the user's stored send time: with one run a day there is no later
// run to catch them, so anyone west of Atlantic time would never be reminded. Early beats never.
// The date only guards against sending twice if the timer runs more than once in a day. It's the
// UTC date because runs land near midnight in zones like Sydney, where a clock change makes two
// runs in a row fall on the same local date. (The column is still called last_sent_local_date.)
export function isDueForCheck(
  user: Pick<NotificationPreferencesRow, "lastSentLocalDate">,
  now: Date
): { runDate: string; due: boolean } {
  const runDate = now.toISOString().slice(0, 10);
  return { runDate, due: user.lastSentLocalDate !== runDate };
}
