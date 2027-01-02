import { beginSlowRequest, endSlowRequest, SLOW_THRESHOLD_MS } from "../lib/slowRequest";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const GONE = "That no longer exists. It may have been deleted in another tab.";
const PASSKEY_FAILED = "That passkey couldn't be verified. Please try again.";

const FRIENDLY_ERRORS: Record<string, string> = {
  internal_error: "Something went wrong on our end. Please try again.",
  unauthorized: "You've been signed out. Please log in again.",
  not_found: GONE,
  bill_not_found: GONE,
  recurring_bill_not_found: GONE,
  payee_not_found: GONE,
  payment_method_not_found: GONE,
  unknown_credential: "That passkey isn't linked to an account here. Try another one, or create an account.",
  credential_needs_migration: "That passkey is too old to use. Please create a new account.",
  missing_or_expired_challenge: "That took too long, so the request expired. Please try again.",
  registration_not_verified: PASSKEY_FAILED,
  authentication_not_verified: PASSKEY_FAILED,
};

let onSignedOut = () => {};

// Called when the server says the session has ended while the app is open.
export function setSignedOutHandler(handler: () => void): () => void {
  onSignedOut = handler;
  return () => {
    onSignedOut = () => {};
  };
}

// What to tell someone whose change didn't save: the reason if the change itself was refused,
// otherwise just to try again.
export function failureHint(err: unknown): string {
  return err instanceof ApiError && err.status >= 400 && err.status < 500 ? err.message : "Please try again.";
}

function errorMessage(response: Response, error: string | undefined): string {
  if (error) return FRIENDLY_ERRORS[error] ?? error;
  // Our API always sends JSON, so anything else is Azure's gateway giving up on it. That happens
  // after 45 seconds, usually because the database is still waking up.
  if (response.status >= 500) {
    return "The server took too long to respond. The database may be waking up, so please try again in a minute.";
  }
  return response.statusText || `Request failed (${response.status})`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    beginSlowRequest();
  }, SLOW_THRESHOLD_MS);

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    // The browser's own message is just "Failed to fetch".
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(slowTimer);
    if (markedSlow) endSlowRequest();
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    // Signing in reports its own failures, which don't mean a session ended.
    if (response.status === 401 && !path.startsWith("/auth/login")) onSignedOut();
    throw new ApiError(response.status, errorMessage(response, body?.error));
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
