// How long the app waits with zero user activity before forcing a logout.
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

// Kept in localStorage so the clock keeps running after the tab is closed, and so being active in
// one tab counts for the others.
const KEY = "lastActiveAt";
const WRITE_INTERVAL_MS = 1000;

let fallback: number | null = null; // for browsers that block localStorage

function lastActiveAt(): number | null {
  try {
    return Number(localStorage.getItem(KEY)) || null;
  } catch {
    return fallback;
  }
}

export function recordActivity(): void {
  const now = Date.now();
  // Mouse movement fires constantly, so don't write every time.
  if (Math.abs(now - (lastActiveAt() ?? 0)) < WRITE_INTERVAL_MS) return;
  fallback = now;
  try {
    localStorage.setItem(KEY, String(now));
  } catch {
    // The fallback covers it.
  }
}

// Zero or less means the user has been away too long.
export function idleTimeLeft(): number {
  const last = lastActiveAt();
  return last === null ? IDLE_TIMEOUT_MS : last + IDLE_TIMEOUT_MS - Date.now();
}
