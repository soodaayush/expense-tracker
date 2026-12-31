import { BillPatch, ImportRowInput } from "../shared/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_NAME_LENGTH = 200;
const MAX_AMOUNT = 9_999_999_999.99; // what the DECIMAL(12,2) columns can hold

// One value that doesn't fit its column fails every other row in the same import batch, so
// everything the database would refuse has to be caught here.
type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

// The shape alone lets through 2026-25-12, which the SQL driver rejects, and 2026-02-31, which JS
// silently rolls over to March. The year limits catch typos like 0026.
function checkDate(raw: unknown, label: string): Checked<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!DATE_RE.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { ok: false, message: `${label} must be a real date in YYYY-MM-DD format.` };
  }
  if (value < "1900" || value >= "2200") {
    return { ok: false, message: `${label} must be between the years 1900 and 2199.` };
  }
  return { ok: true, value };
}

function checkAmount(raw: unknown): Checked<number | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw === "string" && !raw.trim()) return { ok: true, value: null };
  const value = typeof raw === "number" || typeof raw === "string" ? Number(raw) : NaN;
  if (Number.isNaN(value)) return { ok: false, message: "Amount must be a number." };
  if (Math.abs(value) > MAX_AMOUNT) return { ok: false, message: "Amount is too large." };
  return { ok: true, value };
}

export function checkName(raw: unknown, label: string): Checked<string> {
  const value = typeof raw === "string" ? raw.replace(/\0/g, "").trim() : "";
  if (!value) return { ok: false, message: `${label} is required.` };
  if (value.length > MAX_NAME_LENGTH) {
    return { ok: false, message: `${label} can't be longer than ${MAX_NAME_LENGTH} characters.` };
  }
  return { ok: true, value };
}

function checkPaymentMethod(raw: unknown): Checked<string | null> {
  if (typeof raw !== "string" || !raw.trim()) return { ok: true, value: null };
  return checkName(raw, "Payment method");
}

function checkPaidDate(raw: unknown): Checked<string | null> {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  return checkDate(raw, "Paid date");
}

export type RowValidation = { ok: true; row: ImportRowInput } | { ok: false; message: string };

export function validateImportRow(raw: unknown): RowValidation {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "row is not an object" };
  }
  const row = raw as Record<string, unknown>;

  const payee = checkName(row.payee, "Payee");
  if (!payee.ok) return payee;
  const dueDate = checkDate(row.dueDate, "Due date");
  if (!dueDate.ok) return dueDate;
  const amount = checkAmount(row.amount);
  if (!amount.ok) return amount;
  const paidDate = checkPaidDate(row.paidDate);
  if (!paidDate.ok) return paidDate;
  const paymentMethod = checkPaymentMethod(row.paymentMethod);
  if (!paymentMethod.ok) return paymentMethod;

  return {
    ok: true,
    row: {
      payee: payee.value,
      paymentMethod: paymentMethod.value,
      amount: amount.value,
      dueDate: dueDate.value,
      paidDate: paidDate.value,
      notes: typeof row.notes === "string" ? row.notes : "",
    },
  };
}

export type PatchValidation = { ok: true; patch: BillPatch } | { ok: false; message: string };

export function validateBillPatch(raw: unknown): PatchValidation {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "body is not an object" };
  }
  const row = raw as Record<string, unknown>;
  const patch: BillPatch = {};

  if ("payee" in row) {
    const payee = checkName(row.payee, "Payee");
    if (!payee.ok) return payee;
    patch.payee = payee.value;
  }
  if ("dueDate" in row) {
    const dueDate = checkDate(row.dueDate, "Due date");
    if (!dueDate.ok) return dueDate;
    patch.dueDate = dueDate.value;
  }
  if ("amount" in row) {
    const amount = checkAmount(row.amount);
    if (!amount.ok) return amount;
    patch.amount = amount.value;
  }
  if ("paidDate" in row) {
    const paidDate = checkPaidDate(row.paidDate);
    if (!paidDate.ok) return paidDate;
    patch.paidDate = paidDate.value;
  }
  if ("notes" in row) {
    patch.notes = typeof row.notes === "string" ? row.notes : "";
  }
  if ("paymentMethod" in row) {
    const paymentMethod = checkPaymentMethod(row.paymentMethod);
    if (!paymentMethod.ok) return paymentMethod;
    patch.paymentMethod = paymentMethod.value;
  }

  return { ok: true, patch };
}
