import { useEffect, useMemo, useSyncExternalStore } from "react";

import { sessionNeedsInput, type Session } from "../../features/sessions/model/session";
import { setDiscordActivity } from "../../features/settings/data/discordPresence";
import {
  discordPresenceApproval,
  discordPresenceEnabled,
  discordPresenceProject,
  loadDiscordPresenceStyle,
  subscribeDiscordPresence,
} from "../../features/settings/model/discordPresence";
import { isTauri } from "../../platform/tauri/invoke";
import { useLocale } from "../../shared/lib/locale";
import { logError } from "../../shared/lib/log";
import { projectName } from "../../shared/lib/paths";
import { useTurnStartedAt } from "./useTurnStartedAt";
import { useWindowIdle } from "./useWindowIdle";

type Options = {
  sessions: readonly Session[];
  projectCwd: string;
  /** Only the primary window owns the presence; others stay silent. */
  active?: boolean;
};

/**
 * Mirrors the active work into Discord Rich Presence. It sends the same
 * payload only when something changed; the Rust side still coalesces and
 * rate-limits the actual IPC writes.
 */
export function useDiscordPresence({
  sessions,
  projectCwd,
  active = true,
}: Options) {
  const { t } = useLocale();
  const prefEnabled = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceEnabled.load,
  );
  const enabled = active && prefEnabled;
  const includeProject = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceProject.load,
  );
  const showApproval = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceApproval.load,
  );
  const style = useSyncExternalStore(
    subscribeDiscordPresence,
    loadDiscordPresenceStyle,
  );
  const idle = useWindowIdle(enabled);

  const busy = sessions.some((session) => session.busy);
  const awaiting = showApproval && sessions.some(sessionNeedsInput);
  // F8: the project belongs to the session doing the work (or waiting for a
  // decision), not to whichever project the current tab happens to show.
  // Several projects at once stay generic; with no active session the idle
  // line keeps the window's project.
  const activeSessions = sessions.filter(
    (session) => session.busy || (showApproval && sessionNeedsInput(session)),
  );
  const activeProjects = new Set(
    activeSessions
      .map((session) => (session.cwd ? projectName(session.cwd) : ""))
      .filter(Boolean),
  );
  const project = !includeProject
    ? null
    : activeSessions.length > 0
      ? activeProjects.size === 1
        ? [...activeProjects][0]
        : null
      : projectCwd
        ? projectName(projectCwd)
        : null;
  const { startedAt: turnStartedAt, pending: clockPending } =
    useTurnStartedAt(sessions);

  const activity = useMemo(() => {
    if (!enabled) return null;
    // The first render of a turn has no frozen clock yet; the next one does.
    if (clockPending) return null;
    const inProject = project
      ? t("discord.in_project", { project })
      : undefined;
    // "KernelCode" here would repeat the application name Discord already
    // prints above the activity, so idle says what the user is doing. The
    // project appears once: in the details line, never in both.
    let details: string;
    if (idle || !busy) {
      details = project
        ? t("discord.idle_in_project", { project })
        : t("discord.idle");
    } else {
      details = t("discord.working");
      if (style === "branded") {
        details = project
          ? t("discord.branded", { project })
          : t("discord.working");
      } else if (style === "project") {
        details = project
          ? t("discord.working_on", { project })
          : t("discord.working_project");
      }
    }
    // F7: a waiting card is reported even when the window is idle or no turn
    // is busy; only the state line changes, no new copy is introduced.
    const state = awaiting
      ? t("discord.awaiting")
      : busy
        ? style === "working" && inProject
          ? inProject
          : t("discord.session")
        : t("discord.no_session");
    return {
      details,
      state,
      // Only a live, non-idle turn carries a clock. Idle and no-session
      // readings deliberately go out without one.
      ...(!idle && busy && turnStartedAt !== undefined
        ? { startedAt: turnStartedAt }
        : {}),
    };
  }, [
    awaiting,
    busy,
    clockPending,
    enabled,
    idle,
    project,
    style,
    t,
    turnStartedAt,
  ]);

  useEffect(() => {
    if (!isTauri() || !active) return;
    if (!enabled) {
      void setDiscordActivity(null).catch((error) =>
        logError("Could not clear Discord presence:", error),
      );
      return;
    }
    if (!activity) return;
    void setDiscordActivity(activity).catch((error) =>
      logError("Could not update Discord presence:", error),
    );
  }, [activity, active, enabled]);

  useEffect(
    () => () => {
      if (!isTauri() || !active) return;
      void setDiscordActivity(null).catch(() => undefined);
    },
    [active],
  );
}
