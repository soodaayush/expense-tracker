import { expect, test } from "vitest";
import { decodeCsv, parseCsv } from "./csvParse";
import { guessColumnMapping, normalizeRow, parseAmountFlexible } from "./csvValidation";

test("amounts are read in both decimal styles", () => {
  const cases: [string, number | null][] = [
    ["28,50", 28.5], ["1.234,56", 1234.56], ["1,234.56", 1234.56], ["$1,234", 1234], ["1 234,56 $", 1234.56],
    ["1\u00a0234.5", 1234.5], ["1.234.567", 1234567], ["1,234,567.89", 1234567.89], ["-5", -5], ["(12.50)", -12.5],
    [".5", 0.5], ["12.", 12], ["0", 0], ["", null],
  ];
  for (const [text, value] of cases) expect(parseAmountFlexible(text), text).toBe(value);
});

test("amounts that aren't clear are flagged, not guessed", () => {
  for (const text of ["abc", "-", ".", "12,3456", "1e5", "5 or 6", "1,2,3", "$"]) {
    expect(parseAmountFlexible(text), text).toBeNaN();
  }
});

test("files are read in the encoding they were saved in", () => {
  const windows1252 = new Uint8Array([0x43, 0x61, 0x66, 0xe9]);
  expect(decodeCsv(windows1252)).toBe("Café");
  expect(decodeCsv(new TextEncoder().encode("Café 🏠"))).toBe("Café 🏠");
  expect(decodeCsv(new TextEncoder().encode("\uFEFFPayee"))).toBe("Payee"); // our own exports
  expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toBe("A");
});

function preview(csv: string) {
  const { headers, rows } = parseCsv(csv);
  const mapping = guessColumnMapping(headers);
  return rows.map((row) => normalizeRow(row, mapping));
}

test("one uneven row doesn't stop the rest of the file", () => {
  const rows = preview("Payee,Amount,Due Date,Notes\nWater,5,2026-01-02\nRent,1,234,2026-01-02,x\nGas,5,2026-01-02,ok,,\n,,,\n");
  expect(rows.map((r) => r.valid)).toEqual([true, false, true]);
  expect(rows[1].error).toContain("more columns");
});

test("files that can't be read are explained", () => {
  expect(() => parseCsv("")).toThrow("any rows");
  expect(() => parseCsv("Payee,Due Date\n")).toThrow("any rows");
  expect(() => parseCsv('Payee,Due Date\n"Water,2026-01-02\nRent,2026-01-02\n')).toThrow("quote");
  expect(parseCsv("Payee\nWater\n").rows).toHaveLength(1);
});

test("rows the database would refuse are flagged in the preview", () => {
  const rows = preview(
    ["Payee,Amount,Due Date", `${"x".repeat(201)},1,2026-01-02`, "Water,99999999999,2026-01-02", "Water,1,0026-01-02", "Water,1,2026-01-02"].join("\n")
  );
  expect(rows.map((r) => r.valid)).toEqual([false, false, false, true]);
});
