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

// Reads both 1,234.56 and 1.234,56 (also with spaces between thousands), and (12.50) as negative.
// Returns NaN for anything it can't be sure about, so the preview flags it instead of guessing.
export function parseAmountFlexible(input: string): number | null {
  let text = input.trim();
  if (!text) return null;
  const bracketed = /^\((.*)\)$/.exec(text);
  if (bracketed) text = `-${bracketed[1]}`;
  text = text.replace(/[$€£\s']/g, "");

  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    // Whichever comes last is the decimal point.
    text = lastComma > lastDot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (/^-?\d{1,3}(,\d{2,3})*,\d{3}$/.test(text)) {
    text = text.replace(/,/g, "");
  } else if (/^-?\d*,\d{1,2}$/.test(text)) {
    text = text.replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(text)) {
    text = text.replace(/\./g, "");
  }
  return /^-?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
}

// The API's limits (api/src/lib/csv.ts), checked here too so the preview can point at the row.
const MAX_NAME_LENGTH = 200;
const MAX_AMOUNT = 9_999_999_999.99;

function isSensibleYear(isoDate: string): boolean {
  return isoDate >= "1900" && isoDate < "2200";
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

// Papa Parse puts a row's cells beyond the last column here.
const EXTRA_CELLS = "__parsed_extra";

export function normalizeRow(
  raw: Record<string, string | string[]>,
  mapping: Record<TargetField, string | null>,
  dateOrder: DateOrder = "mdy"
): ValidatedRow {
  const cell = (field: TargetField): string => {
    const value = mapping[field] ? raw[mapping[field]] : "";
    return typeof value === "string" ? value : "";
  };
  const input: BillInput = {
    payee: cell("payee").trim(),
    paymentMethod: cell("paymentMethod").trim() || null,
    amount: null,
    dueDate: "",
    paidDate: null,
    notes: cell("notes"),
  };
  const invalid = (error: string): ValidatedRow => ({ input, valid: false, error });

  const extra = raw[EXTRA_CELLS];
  if (Array.isArray(extra) && extra.some((value) => value.trim())) {
    return invalid("This row has more columns than the header row");
  }

  if (!input.payee) return invalid("Payee is required");
  if (input.payee.length > MAX_NAME_LENGTH) return invalid(`Payee is longer than ${MAX_NAME_LENGTH} characters`);
  if (input.paymentMethod && input.paymentMethod.length > MAX_NAME_LENGTH) {
    return invalid(`Payment method is longer than ${MAX_NAME_LENGTH} characters`);
  }

  const dueDate = parseDateFlexible(cell("dueDate"), dateOrder);
  if (!dueDate || !isSensibleYear(dueDate)) return invalid(`Unrecognized due date: "${cell("dueDate")}"`);
  input.dueDate = dueDate;

  const amount = parseAmountFlexible(cell("amount"));
  if (Number.isNaN(amount)) return invalid(`Unrecognized amount: "${cell("amount")}"`);
  if (amount !== null && Math.abs(amount) > MAX_AMOUNT) return invalid(`Amount is too large: "${cell("amount")}"`);
  input.amount = amount;

  if (cell("paidDate").trim()) {
    const paidDate = parseDateFlexible(cell("paidDate"), dateOrder);
    if (!paidDate || !isSensibleYear(paidDate)) return invalid(`Unrecognized paid date: "${cell("paidDate")}"`);
    input.paidDate = paidDate;
  }

  return { input, valid: true };
}
