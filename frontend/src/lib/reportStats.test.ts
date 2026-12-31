import { expect, test } from "vitest";
import { Bill } from "../types/bill";
import { computeReportStats } from "./reportStats";

const bill = (amount: number | null): Bill => ({
  id: "", payeeId: "", payee: "Water", paymentMethodId: null, paymentMethod: null, amount,
  dueDate: "2026-12-01", paidDate: null, notes: "", createdAt: "", updatedAt: "",
});

test("bills without an amount don't lower the average", () => {
  expect(computeReportStats([bill(10), bill(30), bill(null)]).averageAmount).toBe(20);
  expect(computeReportStats([bill(10), bill(0)]).averageAmount).toBe(5);
  expect(computeReportStats([bill(null)]).averageAmount).toBe(0);
});
