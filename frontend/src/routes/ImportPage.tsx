import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ColumnMapper from "../components/import/ColumnMapper";
import CsvDropzone from "../components/import/CsvDropzone";
import ImportPreviewTable from "../components/import/ImportPreviewTable";
import { IMPORT_CHUNK_SIZE, useImportBills } from "../hooks/useBills";
import { CsvRow } from "../lib/csvParse";
import { DateOrder, detectDateOrder, guessColumnMapping, normalizeRow, TargetField } from "../lib/csvValidation";
import { BillInput, ImportResult } from "../types/bill";

type Step = "upload" | "map" | "preview" | "importing" | "done";

export default function ImportPage() {
  const [step, setStep] = useState<Step>("upload");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<CsvRow[]>([]);
  const [mapping, setMapping] = useState<Record<TargetField, string | null>>({
    payee: null,
    paymentMethod: null,
    amount: null,
    dueDate: null,
    paidDate: null,
    notes: null,
  });

  // The rows most recently handed to the mutation and how many of them are already known-attempted
  // from prior tries — lets a retry resend only what's left instead of the whole import.
  const [pendingRows, setPendingRows] = useState<BillInput[]>([]);
  const [importedBeforeThisAttempt, setImportedBeforeThisAttempt] = useState(0);
  const [failedRows, setFailedRows] = useState<string[]>([]);

  const importMutation = useImportBills();

  // null until the user overrides what the file's own dates suggest.
  const [chosenDateOrder, setChosenDateOrder] = useState<DateOrder | null>(null);
  const dateGuess = useMemo(() => {
    const columns = [mapping.dueDate, mapping.paidDate].filter((c): c is string => c !== null);
    return detectDateOrder(rawRows.flatMap((r) => columns.map((c) => String(r[c] ?? ""))));
  }, [rawRows, mapping.dueDate, mapping.paidDate]);
  const dateOrder = chosenDateOrder ?? dateGuess.order ?? "mdy";

  const validatedRows = useMemo(
    () => rawRows.map((r) => normalizeRow(r, mapping, dateOrder)),
    [rawRows, mapping, dateOrder]
  );

  function handleParsed(h: string[], rows: CsvRow[]) {
    setHeaders(h);
    setRawRows(rows);
    setMapping(guessColumnMapping(h));
    setChosenDateOrder(null);
    setStep("map");
  }

  function startImport(rows: BillInput[]) {
    setPendingRows(rows);
    setStep("importing");
    importMutation.mutate(rows, {
      onSuccess: (result) => {
        noteFailures(rows, result.errors);
        setStep("done");
      },
    });
  }

  // Named by bill, since row numbers here don't count the ones skipped in the preview.
  function noteFailures(rows: BillInput[], errors: ImportResult["errors"]) {
    const failures = errors.map((e) => `${rows[e.rowIndex].payee}, due ${rows[e.rowIndex].dueDate}: ${e.message}`);
    setFailedRows((previous) => [...previous, ...failures]);
  }

  function handleImport() {
    const validInputs = validatedRows.filter((r) => r.valid).map((r) => r.input);
    setImportedBeforeThisAttempt(0);
    setFailedRows([]);
    startImport(validInputs);
  }

  function handleRetry() {
    const attempted = Math.min(
      (importMutation.progress?.completedChunks ?? 0) * IMPORT_CHUNK_SIZE,
      pendingRows.length
    );
    setImportedBeforeThisAttempt((prev) => prev + (importMutation.progress?.inserted ?? 0));
    noteFailures(pendingRows, importMutation.progress?.errors ?? []);
    startImport(pendingRows.slice(attempted));
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>Import bills from CSV</h1>
        <Link to="/" className="btn-link">
          Back to bills
        </Link>
      </header>

      {step === "upload" && <CsvDropzone onParsed={handleParsed} />}

      {step === "map" && (
        <>
          <ColumnMapper headers={headers} mapping={mapping} onChange={setMapping} />
          <button className="btn btn-primary" onClick={() => setStep("preview")}>
            Preview
          </button>
        </>
      )}

      {step === "preview" && (
        <>
          {dateGuess.hasSlashDates && (
            <div className="column-mapper">
              <label>
                Read dates like 05/06/2026 as
                <select value={dateOrder} onChange={(e) => setChosenDateOrder(e.target.value as DateOrder)}>
                  <option value="mdy">Month/Day/Year (May 6)</option>
                  <option value="dmy">Day/Month/Year (June 5)</option>
                </select>
              </label>
              {dateGuess.order === null && (
                <p>We couldn't tell which order this file uses. Check the dates below before importing.</p>
              )}
            </div>
          )}
          <ImportPreviewTable rows={validatedRows} />
          <div className="import-actions">
            <button className="btn-link" onClick={() => setStep("map")}>
              Back to mapping
            </button>
            <button
              className="btn btn-primary"
              onClick={handleImport}
              disabled={importMutation.isPending || !validatedRows.some((r) => r.valid)}
            >
              Import {validatedRows.filter((r) => r.valid).length} bills
            </button>
          </div>
        </>
      )}

      {step === "importing" && (
        <div>
          {importMutation.isError ? (
            <>
              <p className="auth-error">
                Import stopped partway ({(importMutation.error as Error).message}){" "}
                {importedBeforeThisAttempt + (importMutation.progress?.inserted ?? 0)} of{" "}
                {pendingRows.length + importedBeforeThisAttempt} bills were saved before it failed.
              </p>
              <button className="btn btn-primary" onClick={handleRetry}>
                Retry remaining {pendingRows.length - (importMutation.progress?.completedChunks ?? 0) * IMPORT_CHUNK_SIZE} bills
              </button>
            </>
          ) : (
            <p>
              Importing… {importMutation.progress?.inserted ?? 0} of {pendingRows.length} bills saved
              {importMutation.progress
                ? ` (batch ${importMutation.progress.completedChunks} of ${importMutation.progress.totalChunks})`
                : ""}
            </p>
          )}
        </div>
      )}

      {step === "done" && importMutation.data && (
        <div>
          <p>
            Imported {importedBeforeThisAttempt + importMutation.data.inserted} bills.{" "}
            {failedRows.length > 0 && `${failedRows.length} ${failedRows.length === 1 ? "row" : "rows"} failed.`}
          </p>
          {failedRows.length > 0 && (
            <ul>
              {failedRows.map((failure, i) => (
                <li key={i}>{failure}</li>
              ))}
            </ul>
          )}
          <Link to="/" className="btn btn-primary">
            View bills
          </Link>
        </div>
      )}
    </div>
  );
}
