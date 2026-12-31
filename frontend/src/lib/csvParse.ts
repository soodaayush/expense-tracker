import Papa from "papaparse";

export type CsvRow = Record<string, string | string[]>;

// Excel's plain "CSV" option saves in the older Windows encoding, where reading as UTF-8 would turn
// "Café" into "Caf\uFFFD". Real UTF-8 almost never fails the strict check by accident.
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseCsv(text: string): { headers: string[]; rows: CsvRow[] } {
  const { data, errors, meta } = Papa.parse<CsvRow>(text, { header: true, skipEmptyLines: "greedy" });
  // A stray quote can swallow whole rows, so stop. Rows with too few or too many columns are
  // left for the preview to judge one by one.
  const quote = errors.find((e) => e.type === "Quotes");
  if (quote) {
    throw new Error(`There's a misplaced quote mark near row ${(quote.row ?? 0) + 2}. Fix it and try again.`);
  }
  if (data.length === 0) throw new Error("That file doesn't have any rows to import.");
  return { headers: meta.fields ?? [], rows: data };
}
