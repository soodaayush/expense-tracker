const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Run the real timer handler with the database, email and Functions host faked.
let timer;
let sent = [];
let createUpcomingBills = async () => {};
const user = { userId: "u1", email: "a@example.com", leadDays: 3, sendHour: 9, sendMinute: 0, lastSentLocalDate: null };
const fakes = {
  "@azure/functions": { app: { timer: (_name, options) => (timer = options) } },
  "../lib/db": {
    listEnabledNotificationPreferences: async () => [{ ...user }],
    findBillsNeedingReminder: async () => [{ id: "b1" }],
    markBillsReminded: async () => {},
    markNotificationCheckDone: async (_id, date) => (user.lastSentLocalDate = date),
    closePool: async () => {},
    createUpcomingBills: () => createUpcomingBills(),
  },
  "../lib/email": { sendReminderDigest: async (to) => sent.push(to) },
};
const load = Module._load;
Module._load = (request, ...rest) => fakes[request] ?? load(request, ...rest);
require("../dist/src/functions/notificationsSend");
Module._load = load;

test("every time zone is reminded exactly once a day, all year", async (t) => {
  const hour = Number(timer.schedule.split(" ")[2]);
  const context = { error: (...args) => assert.fail(args.join(" ")) };
  t.mock.timers.enable({ apis: ["Date"] });
  for (const timeZone of ["America/Halifax", "America/Toronto", "America/Vancouver", "Pacific/Honolulu", "Europe/London", "Australia/Sydney", "Pacific/Auckland"]) {
    Object.assign(user, { timeZone, lastSentLocalDate: null });
    for (let day = 0; day < 365; day++) {
      t.mock.timers.setTime(Date.UTC(2026, 0, 1 + day, hour));
      sent = [];
      await timer.handler({}, context);
      await timer.handler({}, context);
      assert.equal(sent.length, 1, `${timeZone}, day ${day}: sent ${sent.length}`);
    }
  }
});

test("reminders still go out if adding recurring bills fails", async () => {
  createUpcomingBills = async () => {
    throw new Error("no such procedure");
  };
  const errors = [];
  Object.assign(user, { lastSentLocalDate: null });
  sent = [];
  await timer.handler({}, { error: (message) => errors.push(message) });
  assert.equal(sent.length, 1);
  assert.equal(errors.length, 1);
});
