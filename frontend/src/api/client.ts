import { beginSlowRequest, endSlowRequest, SLOW_THRESHOLD_MS } from "../lib/slowRequest";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function errorMessage(response: Response, error: string | undefined): string {
  if (error === "internal_error") return "Something went wrong on our end. Please try again.";
  if (error) return error;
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
  } finally {
    clearTimeout(slowTimer);
    if (markedSlow) endSlowRequest();
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, errorMessage(response, body?.error));
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
