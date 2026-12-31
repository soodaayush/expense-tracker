import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { logout } from "../api/auth";
import { idleTimeLeft, recordActivity } from "../lib/idle";
import { endSession } from "./useSession";

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "wheel", "scroll", "touchstart"] as const;

// Logs the user out after 15 minutes of no mouse/keyboard/touch activity in any tab. A session left
// open on a shared or unattended device shouldn't stay signed in indefinitely just because the
// 30-day session cookie is still valid. useSession covers coming back to a closed tab.
export function useIdleLogout(enabled: boolean) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function handleIdle() {
      stop();
      await logout().catch(() => {});
      endSession(queryClient);
      navigate("/login", { replace: true });
    }

    function check() {
      const left = idleTimeLeft();
      if (left <= 0) void handleIdle();
      else timer = setTimeout(check, left);
    }

    function handleActivity() {
      if (stopped) return;
      // Timers don't run while a laptop sleeps, so the first movement after waking can come before
      // the check does.
      if (idleTimeLeft() <= 0) void handleIdle();
      else recordActivity();
    }

    function stop() {
      stopped = true;
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, handleActivity));
    }

    handleActivity();
    if (!stopped) check();
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, handleActivity, { passive: true }));
    return stop;
  }, [enabled, navigate, queryClient]);
}
