import { afterEach, expect, test, vi } from "vitest";
import { detectDateOrder, guessColumnMapping, normalizeRow, parseDateFlexible } from "./csvValidation";
import { todayISO } from "./dateUtils";
import { localSendTime } from "./notificationTime";

afterEach(() => vi.useRealTimers());

test("today is the user's date, not the UTC date", () => {
  vi.useFakeTimers({ now: new Date("2026-12-30T01:00:00Z") }); // 9pm on Dec 29 in Halifax
  expect(todayISO()).toBe("2026-12-29");
});

test("impossible dates are rejected in every format", () => {
  for (const value of ["2026-25-12", "2026-02-31", "31-Feb-2026", "02/31/2026", "25/12/2026"]) {
    expect(parseDateFlexible(value), value).toBeNull();
  }
  expect(parseDateFlexible("2028-02-29")).toBe("2028-02-29");
  expect(parseDateFlexible("5-Jun-2026")).toBe("2026-06-05");
});

test("slash dates follow the chosen order", () => {
  expect(parseDateFlexible("05/06/2026", "mdy")).toBe("2026-05-06");
  expect(parseDateFlexible("05/06/2026", "dmy")).toBe("2026-06-05");
});

test("date order is worked out from the file when possible", () => {
  expect(detectDateOrder(["05/06/2026", "25/12/2026"])).toEqual({ hasSlashDates: true, order: "dmy" });
  expect(detectDateOrder(["05/06/2026", "12/25/2026"])).toEqual({ hasSlashDates: true, order: "mdy" });
  expect(detectDateOrder(["05/06/2026"])).toEqual({ hasSlashDates: true, order: null });
  expect(detectDateOrder(["2026-05-06", ""])).toEqual({ hasSlashDates: false, order: null });
});

test("a row with an impossible date is flagged in the preview", () => {
  const mapping = guessColumnMapping(["Payee", "Due Date"]);
  expect(normalizeRow({ Payee: "Water", "Due Date": "2026-25-12" }, mapping).valid).toBe(false);
});

test("send time is shown in the user's zone", () => {
  const winter = new Date("2026-01-15T00:00:00Z");
  expect(localSendTime("America/Halifax", winter)).toMatch(/^9:00\sAM$/);
  expect(localSendTime("America/Vancouver", winter)).toMatch(/^5:00\sAM$/);
});
