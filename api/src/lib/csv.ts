import { BillPatch, ImportRowInput } from "../shared/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// The shape alone lets through 2026-25-12, which the SQL driver rejects (failing every other row
// in the same import batch), and 2026-02-31, which JS silently rolls over to March.
function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value) || value < "0001") return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type RowValidation = { ok: true; row: ImportRowInput } | { ok: false; message: string };

export function validateImportRow(raw: unknown): RowValidation {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "row is not an object" };
  }
  const row = raw as Record<string, unknown>;

  const payee = typeof row.payee === "string" ? row.payee.trim() : "";
  if (!payee) return { ok: false, message: "payee is required" };

  const dueDate = typeof row.dueDate === "string" ? row.dueDate.trim() : "";
  if (!isRealDate(dueDate)) return { ok: false, message: "dueDate must be a real date in YYYY-MM-DD format" };

  let amount: number | null = null;
  if (row.amount !== null && row.amount !== undefined && row.amount !== "") {
    const parsed = typeof row.amount === "number" ? row.amount : Number(row.amount);
    if (!Number.isFinite(parsed)) return { ok: false, message: "amount is not a valid number" };
    amount = parsed;
  }

  let paidDate: string | null = null;
  if (row.paidDate !== null && row.paidDate !== undefined && row.paidDate !== "") {
    const value = String(row.paidDate).trim();
    if (!isRealDate(value)) return { ok: false, message: "paidDate must be a real date in YYYY-MM-DD format" };
    paidDate = value;
  }

  const notes = typeof row.notes === "string" ? row.notes : "";

  const paymentMethod =
    typeof row.paymentMethod === "string" && row.paymentMethod.trim() ? row.paymentMethod.trim() : null;

  return { ok: true, row: { payee, paymentMethod, amount, dueDate, paidDate, notes } };
}

export type PatchValidation = { ok: true; patch: BillPatch } | { ok: false; message: string };

export function validateBillPatch(raw: unknown): PatchValidation {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "body is not an object" };
  }
  const row = raw as Record<string, unknown>;
  const patch: BillPatch = {};

  if ("payee" in row) {
    const payee = typeof row.payee === "string" ? row.payee.trim() : "";
    if (!payee) return { ok: false, message: "payee cannot be empty" };
    patch.payee = payee;
  }

  if ("dueDate" in row) {
    const dueDate = typeof row.dueDate === "string" ? row.dueDate.trim() : "";
    if (!isRealDate(dueDate)) return { ok: false, message: "dueDate must be a real date in YYYY-MM-DD format" };
    patch.dueDate = dueDate;
  }

  if ("amount" in row) {
    if (row.amount === null || row.amount === "") {
      patch.amount = null;
    } else {
      const parsed = typeof row.amount === "number" ? row.amount : Number(row.amount);
      if (!Number.isFinite(parsed)) return { ok: false, message: "amount is not a valid number" };
      patch.amount = parsed;
    }
  }

  if ("paidDate" in row) {
    if (row.paidDate === null || row.paidDate === "") {
      patch.paidDate = null;
    } else {
      const value = String(row.paidDate).trim();
      if (!isRealDate(value)) return { ok: false, message: "paidDate must be a real date in YYYY-MM-DD format" };
      patch.paidDate = value;
    }
  }

  if ("notes" in row) {
    patch.notes = typeof row.notes === "string" ? row.notes : "";
  }

  if ("paymentMethod" in row) {
    patch.paymentMethod =
      typeof row.paymentMethod === "string" && row.paymentMethod.trim() ? row.paymentMethod.trim() : null;
  }

  return { ok: true, patch };
}
