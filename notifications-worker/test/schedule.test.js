const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Run the real timer handler with the database, email and Functions host faked.
let timer;
let sent = [];
let createUpcomingBills = async () => {};
let checkedDates = [];
let send = async () => {};
const user = { userId: "u1", email: "a@example.com", leadDays: 3, sendHour: 9, sendMinute: 0, lastSentLocalDate: null };
const fakes = {
  "@azure/functions": { app: { timer: (_name, options) => (timer = options) } },
  "../lib/db": {
    listEnabledNotificationPreferences: async () => [{ ...user }],
    findBillsNeedingReminder: async (_id, _leadDays, today) => (checkedDates.push(today), [{ id: "b1" }]),
    markBillsReminded: async () => {},
    markNotificationCheckDone: async (_id, date) => (user.lastSentLocalDate = date),
    closePool: async () => {},
    createUpcomingBills: () => createUpcomingBills(),
  },
  "../lib/email": { sendReminderDigest: async (to) => (sent.push(to), send()) },
};
const load = Module._load;
Module._load = (request, ...rest) => fakes[request] ?? load(request, ...rest);
process.env.HOURLY_REMINDERS = "true";
require("../dist/src/functions/notificationsSend");
const hourlyTimer = timer;
delete process.env.HOURLY_REMINDERS;
for (const file of ["functions/notificationsSend", "lib/schedule"]) delete require.cache[require.resolve(`../dist/src/${file}`)];
require("../dist/src/functions/notificationsSend");
Module._load = load;

test("hourly checks email everyone at 9am their time, once a day, all year", async (t) => {
  assert.equal(hourlyTimer.schedule, "0 0 * * * *");
  const context = { error: (...args) => assert.fail(args.join(" ")) };
  t.mock.timers.enable({ apis: ["Date"] });
  for (const timeZone of ["America/Halifax", "America/Vancouver", "Pacific/Honolulu", "Europe/London", "Asia/Kolkata", "Australia/Sydney", "Pacific/Auckland"]) {
    Object.assign(user, { timeZone, lastSentLocalDate: null });
    const local = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" });
    const days = new Set();
    checkedDates = [];
    for (let hour = 0; hour < 365 * 24; hour++) {
      const now = Date.UTC(2026, 0, 1, hour);
      t.mock.timers.setTime(now);
      sent = [];
      await hourlyTimer.handler({}, context);
      if (sent.length === 0) continue;
      const [date, time] = local.format(now).split(" ");
      // The first run can land later in the day, as it would when someone turns reminders on.
      if (days.size > 0) assert.match(time, /^09:/, `${timeZone} ${date}`);
      assert.equal(checkedDates.at(-1), date, "bills are picked using the user's own date");
      assert.ok(!days.has(date), `${timeZone} emailed twice on ${date}`);
      days.add(date);
    }
    assert.ok(days.size >= 365, `${timeZone}: ${days.size} days`);
  }
});

test("a missed 9am run is made up later, and a failed send isn't repeated every hour", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 15, 16) }); // noon in Halifax
  Object.assign(user, { timeZone: "America/Halifax", lastSentLocalDate: "2026-01-14" });
  const errors = [];
  sent = [];
  send = async () => {
    throw new Error("email service down");
  };
  for (let hour = 0; hour < 3; hour++) {
    await hourlyTimer.handler({}, { error: (message) => errors.push(message) });
    t.mock.timers.tick(3600_000);
  }
  send = async () => {};
  assert.equal(sent.length, 1);
  assert.equal(errors.length, 1);
});

test("without hourly checks, every time zone is still reminded exactly once a day", async (t) => {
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
