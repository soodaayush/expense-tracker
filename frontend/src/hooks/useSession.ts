import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSession, logout } from "../api/auth";
import { idleTimeLeft, recordActivity } from "../lib/idle";

const SESSION_KEY = ["session"];

// Written on every sign-in and sign-out. The other tabs share the cookie, so without this they'd
// keep showing the old account's bills while saving to the new one.
const SESSION_CHANGED = "sessionChangedAt";

function tellOtherTabs() {
  try {
    localStorage.setItem(SESSION_CHANGED, String(Date.now()));
  } catch {
    // Storage is blocked, so other tabs find out from their next request.
  }
}

export function followOtherTabs(queryClient: QueryClient): () => void {
  function handleStorage(e: StorageEvent) {
    // Starts over from the session check, as if the page had just been opened.
    if (e.key === SESSION_CHANGED) void queryClient.resetQueries();
  }
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

// Query keys like ["bills"] aren't per-user, so anything left in the cache would be shown to
// whoever signs in next on this tab.
function clearUserData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
}

export function endSession(queryClient: QueryClient) {
  markSignedOut(queryClient);
  tellOtherTabs();
}

// For when the server has already ended the session.
export function markSignedOut(queryClient: QueryClient) {
  queryClient.setQueryData(SESSION_KEY, { authenticated: false });
  clearUserData(queryClient);
}

// Also clears on sign-in, since a session can end without a logout (e.g. the cookie expiring).
export async function startSession(queryClient: QueryClient) {
  clearUserData(queryClient);
  recordActivity();
  await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
  tellOtherTabs();
}

// Someone who closed the tab and came back after the idle limit is signed out before anything loads.
async function checkSession() {
  if (idleTimeLeft() > 0) return fetchSession();
  await logout().catch(() => {});
  return { authenticated: false };
}

export function useSession() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: checkSession,
    staleTime: 60_000,
  });

  return {
    authenticated: query.data?.authenticated ?? false,
    displayName: query.data?.displayName,
    isLoading: query.isLoading,
    startSession: () => startSession(queryClient),
    endSession: () => endSession(queryClient),
  };
}
