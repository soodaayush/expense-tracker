import { app, InvocationContext, Timer } from "@azure/functions";
import {
  closePool,
  findBillsNeedingReminder,
  listEnabledNotificationPreferences,
  markBillsReminded,
  markNotificationCheckDone,
} from "../lib/db";
import { sendReminderDigest } from "../lib/email";
import { DAILY_SCHEDULE, isDueForCheck } from "../lib/schedule";

app.timer("notificationsSend", {
  schedule: DAILY_SCHEDULE,
  handler: async (_myTimer: Timer, context: InvocationContext) => {
    const now = new Date();
    try {
      const users = await listEnabledNotificationPreferences();

      for (const user of users) {
        try {
          const { runDate, due } = isDueForCheck(user, now);
          if (!due) continue;

          const bills = await findBillsNeedingReminder(user.userId, user.leadDays);
          if (bills.length > 0 && user.email) {
            await sendReminderDigest(user.email, bills);
            await markBillsReminded(
              user.userId,
              bills.map((b) => b.id)
            );
          }
          await markNotificationCheckDone(user.userId, runDate);
        } catch (err) {
          // One user's failure (bad email, transient ACS error) shouldn't block everyone else's
          // reminders — log and move on rather than letting the whole run throw.
          context.error(`notificationsSend failed for user ${user.userId}`, err);
        }
      }
    } finally {
      // Always close, even if listEnabledNotificationPreferences itself failed before the loop
      // — an open connection left behind after an error blocks auto-pause exactly the same as
      // one left behind after success.
      await closePool();
    }
  },
});
