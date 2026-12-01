import { useCallback, type RefObject } from "react";

import { firstEnabledHarness } from "../../features/sessions/model/models";
import { newSession, type Session } from "../../features/sessions/model/session";

/** New session for a tab that has no session left, seeded from the first one. */
export function useWorkspaceTabLifecycleSeed(
  sessionsRef: RefObject<Session[]>,
): (cwd: string) => Session {
  return useCallback((cwd: string) => {
    const seed = sessionsRef.current[0];
    const harness = firstEnabledHarness(cwd, seed?.harness ?? "opencode");
    const keepsProvider = harness === seed?.harness;
    return newSession(
      harness,
      cwd,
      keepsProvider ? seed?.model : undefined,
      seed?.runtimeMode,
      keepsProvider ? seed?.modelSettings : undefined,
    );
  }, [sessionsRef]);
}
