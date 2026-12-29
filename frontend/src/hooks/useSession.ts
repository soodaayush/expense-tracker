import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSession } from "../api/auth";

const SESSION_KEY = ["session"];

// Query keys like ["bills"] aren't per-user, so anything left in the cache would be shown to
// whoever signs in next on this tab.
function clearUserData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
}

export function endSession(queryClient: QueryClient) {
  queryClient.setQueryData(SESSION_KEY, { authenticated: false });
  clearUserData(queryClient);
}

// Also clears on sign-in, since a session can end without a logout (e.g. the cookie expiring).
export async function startSession(queryClient: QueryClient) {
  clearUserData(queryClient);
  await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
}

export function useSession() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: fetchSession,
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
