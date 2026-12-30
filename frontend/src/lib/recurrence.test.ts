import { expect, test } from "vitest";
import { describeSchedule } from "./recurrence";

test("schedules are described in plain words", () => {
  expect(describeSchedule("monthly", "2027-01-03")).toBe("Monthly on the 3rd");
  expect(describeSchedule("monthly", "2027-01-11")).toBe("Monthly on the 11th");
  expect(describeSchedule("monthly", "2027-01-31")).toBe("Monthly on the 31st (or the month's last day)");
  expect(describeSchedule("weekly", "2027-01-03")).toBe("Weekly on Sunday");
  expect(describeSchedule("yearly", "2027-01-03")).toMatch(/^Yearly on Jan\.? 3$/);
});
