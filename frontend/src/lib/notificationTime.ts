// Must match DAILY_SCHEDULE in notifications-worker/src/lib/schedule.ts.
const SEND_HOUR_UTC = 13;

// Reminders go out to everyone at one fixed UTC time, so show what that is for this user.
export function localSendTime(timeZone: string, now: Date = new Date()): string {
  const sendAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), SEND_HOUR_UTC));
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(sendAt);
}
