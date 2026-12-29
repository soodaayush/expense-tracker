import { HttpResponseInit } from "@azure/functions";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DB_CONNECTION_CODES = new Set([
  "ELOGIN", "ETIMEOUT", "ESOCKET", "ECONNCLOSED", "ENOTOPEN", "EINSTLOOKUP", "ENOCONN", "ECONNRESET",
]);

// Azure SQL's "database is unavailable / paused / out of free allowance" errors, which can also
// arrive on an already open connection as ordinary query errors.
const DB_UNAVAILABLE_NUMBERS = new Set([4060, 40197, 40501, 40613, 42119, 49918, 49919, 49920]);

interface DbErrorDetails {
  name: string;
  code?: string;
  number?: number;
  message: string;
}

// mssql wraps the driver's error, and the number that says what went wrong is often only on the
// inner one.
function dbErrorDetails(err: unknown): DbErrorDetails | null {
  if (!(err instanceof Error)) return null;
  const outer = err as Error & { code?: string; number?: number; originalError?: unknown };
  const inner = outer.originalError as { number?: number; info?: { number?: number } } | undefined;
  return {
    name: outer.name,
    code: outer.code,
    number: outer.number ?? inner?.number ?? inner?.info?.number,
    message: outer.message,
  };
}

export function isDatabaseUnavailable(err: unknown): boolean {
  const details = dbErrorDetails(err);
  if (!details || !["ConnectionError", "RequestError", "TransactionError"].includes(details.name)) return false;
  return (
    details.name === "ConnectionError" ||
    DB_CONNECTION_CODES.has(details.code ?? "") ||
    DB_UNAVAILABLE_NUMBERS.has(details.number ?? 0)
  );
}

export function errorResponse(err: unknown): HttpResponseInit {
  if (err instanceof HttpError) {
    return { status: err.status, jsonBody: { error: err.message } };
  }
  if (isDatabaseUnavailable(err)) {
    // The cause (wrong login, missing database, used-up free allowance...) is only for the logs.
    console.error("database unavailable", JSON.stringify(dbErrorDetails(err)));
    return {
      status: 503,
      jsonBody: { error: "The database is unavailable right now. Please try again in a minute." },
    };
  }
  console.error(err);
  return { status: 500, jsonBody: { error: "internal_error" } };
}
