import { BillInput, FREQUENCIES, Frequency } from "../shared/types";
import { validateBillPatch, validateImportRow } from "./csv";

export type RecurringValidation =
  | { ok: true; bill: BillInput; frequency: Frequency }
  | { ok: false; message: string };

export function validateRecurringBill(raw: unknown): RecurringValidation {
  const bill = validateImportRow(raw);
  if (!bill.ok) return bill;

  const frequency = (raw as Record<string, unknown>).frequency as Frequency;
  if (!FREQUENCIES.includes(frequency)) {
    return { ok: false, message: `frequency must be one of ${FREQUENCIES.join(", ")}` };
  }
  // Keeps a mistyped year from producing an absurd schedule.
  if (bill.row.dueDate < "2000" || bill.row.dueDate >= "2100") {
    return { ok: false, message: "Due date must be between the years 2000 and 2099 for a repeating bill." };
  }
  return { ok: true, bill: bill.row, frequency };
}

export function validateRecurringAmount(raw: unknown): { ok: true; amount: number | null } | { ok: false; message: string } {
  const result = validateBillPatch(raw);
  if (!result.ok) return result;
  if (result.patch.amount === undefined) return { ok: false, message: "amount is required" };
  return { ok: true, amount: result.patch.amount };
}
