import { expect, test } from "vitest";
import { Bill } from "../types/bill";
import { computeReportStats } from "./reportStats";

const bill = (amount: number | null, paidDate: string | null = null): Bill => ({
  id: "", payeeId: "", payee: "Water", paymentMethodId: null, paymentMethod: null, amount,
  dueDate: "2026-12-01", paidDate, notes: "", createdAt: "", updatedAt: "",
});

test("bills without an amount don't lower the average", () => {
  expect(computeReportStats([bill(10), bill(30), bill(null)]).averageAmount).toBe(20);
  expect(computeReportStats([bill(10), bill(0)]).averageAmount).toBe(5);
  expect(computeReportStats([bill(null)]).averageAmount).toBe(0);
});

test("months with nothing paid count as zero", () => {
  const stats = computeReportStats([bill(100, "2026-11-05"), bill(150, "2027-02-05")]);
  expect(stats.monthlySpend.map((m) => m.month)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  expect(stats.monthlySpend.map((m) => m.total)).toEqual([100, 0, 0, 150]);
  expect(stats.monthOverMonthChangePct).toBeNull(); // nothing in January to compare with
  expect(computeReportStats([bill(100, "2026-12-05"), bill(150, "2027-01-05")]).monthOverMonthChangePct).toBe(0.5);
});

test("a mistyped year doesn't fill in centuries of months", () => {
  expect(computeReportStats([bill(1, "1926-01-05"), bill(1, "2026-01-05")]).monthlySpend).toHaveLength(2);
});
