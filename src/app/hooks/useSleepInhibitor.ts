import { useEffect, useMemo } from "react";

import { setActiveTurns } from "../../features/settings/data/power";

import { logError } from "../../shared/lib/log";

type BusySession = {
  id: string;
  busy?: boolean;
};

/**
 * Mirrors the live turns into the host's sleep inhibitor. The key is a sorted
 * string so streaming updates that keep the same busy set do not re-send, and
 * a visibility change re-syncs after a failed or missed call.
 */
export function useSleepInhibitor(sessions: readonly BusySession[]) {
  const busyKey = useMemo(
    () =>
      sessions
        .filter((session) => session.busy)
        .map((session) => session.id)
        .sort()
        .join("\0"),
    [sessions],
  );

  useEffect(() => {
    const ids = busyKey ? busyKey.split("\0") : [];
    let alive = true;
    const send = () => {
      void setActiveTurns(ids).catch((error) => {
        if (!alive) return;
        logError("Could not update the sleep inhibitor:", error);
      });
    };
    send();
    const onVisible = () => {
      if (document.visibilityState === "visible") send();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [busyKey]);
}
