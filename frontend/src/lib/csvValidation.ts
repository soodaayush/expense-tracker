import { BillInput } from "../types/bill";
import { parseISODate } from "./dateUtils";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export type DateOrder = "mdy" | "dmy";

const SLASH_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export interface DateOrderGuess {
  hasSlashDates: boolean;
  // null when every slash date could be read either way (e.g. 05/06/2026)
  order: DateOrder | null;
}

// A number over 12 can't be a month, so one such date settles the order for the whole file.
export function detectDateOrder(values: string[]): DateOrderGuess {
  let slashDates = 0;
  let dayFirst = 0;
  let monthFirst = 0;
  for (const value of values) {
    const match = SLASH_DATE_RE.exec(value.trim());
    if (!match) continue;
    slashDates += 1;
    if (Number(match[1]) > 12) dayFirst += 1;
    if (Number(match[2]) > 12) monthFirst += 1;
  }
  const order = dayFirst === monthFirst ? null : dayFirst > monthFirst ? "dmy" : "mdy";
  return { hasSlashDates: slashDates > 0, order };
}

function toRealDate(year: string, month: string, day: string): string | null {
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return parseISODate(iso) ? iso : null;
}

export function parseDateFlexible(input: string, order: DateOrder = "mdy"): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return parseISODate(trimmed) ? trimmed : null;

  const dMonY = trimmed.match(/^(\d{1,2})-([A-Za-z]{3,})-(\d{4})$/);
  if (dMonY) {
    const monthIdx = MONTHS.indexOf(dMonY[2].slice(0, 3).toLowerCase());
    if (monthIdx >= 0) {
      return toRealDate(dMonY[3], String(monthIdx + 1), dMonY[1]);
    }
  }

  const slash = SLASH_DATE_RE.exec(trimmed);
  if (slash) {
    const [, first, second, year] = slash;
    return order === "dmy" ? toRealDate(year, second, first) : toRealDate(year, first, second);
  }

  return null;
}

export function parseAmountFlexible(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[$,]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export const TARGET_FIELDS = ["payee", "paymentMethod", "amount", "dueDate", "paidDate", "notes"] as const;
export type TargetField = (typeof TARGET_FIELDS)[number];

export const FIELD_LABELS: Record<TargetField, string> = {
  payee: "Payee",
  paymentMethod: "Payment Method",
  amount: "Amount",
  dueDate: "Due Date",
  paidDate: "Paid Date",
  notes: "Notes",
};

export function guessColumnMapping(headers: string[]): Record<TargetField, string | null> {
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const mapping = {} as Record<TargetField, string | null>;
  const aliases: Record<TargetField, string[]> = {
    payee: ["payee", "name", "vendor"],
    paymentMethod: ["paymentmethod", "paymethod", "method", "payment"],
    amount: ["amount", "amt"],
    dueDate: ["duedate", "due"],
    paidDate: ["paiddate", "paid"],
    notes: ["notes", "note", "memo"],
  };
  for (const field of TARGET_FIELDS) {
    const match = headers.find((h) => aliases[field].includes(normalize(h)));
    mapping[field] = match ?? null;
  }
  return mapping;
}

export interface ValidatedRow {
  input: BillInput;
  valid: boolean;
  error?: string;
}

export function normalizeRow(
  raw: Record<string, string>,
  mapping: Record<TargetField, string | null>,
  dateOrder: DateOrder = "mdy"
): ValidatedRow {
  const rawPayee = mapping.payee ? raw[mapping.payee] ?? "" : "";
  const rawPaymentMethod = mapping.paymentMethod ? raw[mapping.paymentMethod] ?? "" : "";
  const rawAmount = mapping.amount ? raw[mapping.amount] ?? "" : "";
  const rawDueDate = mapping.dueDate ? raw[mapping.dueDate] ?? "" : "";
  const rawPaidDate = mapping.paidDate ? raw[mapping.paidDate] ?? "" : "";
  const rawNotes = mapping.notes ? raw[mapping.notes] ?? "" : "";

  const paymentMethod = rawPaymentMethod.trim() || null;

  const payee = rawPayee.trim();
  if (!payee) {
    return { input: { payee: "", paymentMethod: null, amount: null, dueDate: "", paidDate: null, notes: "" }, valid: false, error: "Payee is required" };
  }

  const dueDate = parseDateFlexible(rawDueDate, dateOrder);
  if (!dueDate) {
    return { input: { payee, paymentMethod: null, amount: null, dueDate: "", paidDate: null, notes: "" }, valid: false, error: `Unrecognized due date: "${rawDueDate}"` };
  }

  const amount = parseAmountFlexible(rawAmount);
  if (amount !== null && Number.isNaN(amount)) {
    return { input: { payee, paymentMethod: null, amount: null, dueDate, paidDate: null, notes: "" }, valid: false, error: `Unrecognized amount: "${rawAmount}"` };
  }

  let paidDate: string | null = null;
  if (rawPaidDate.trim()) {
    paidDate = parseDateFlexible(rawPaidDate, dateOrder);
    if (!paidDate) {
      return { input: { payee, paymentMethod, amount, dueDate, paidDate: null, notes: "" }, valid: false, error: `Unrecognized paid date: "${rawPaidDate}"` };
    }
  }

  return { input: { payee, paymentMethod, amount, dueDate, paidDate, notes: rawNotes }, valid: true };
}
