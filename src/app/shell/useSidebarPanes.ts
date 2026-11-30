import { useEffect, useMemo, useRef, useState } from "react";

import { useLocale } from "../../shared/lib/locale";
import type { RightPanelTab } from "../../features/settings/model/appearance";
import type { SidebarTab } from "./SidebarProps";
import { useBackgroundShells } from "../../features/sessions/ui/useBackgroundShells";
import { useSessionShellHistory } from "../../features/sessions/ui/useSessionShellHistory";
import { isShellRunning } from "../../features/sessions/model/backgroundShells";
import { useGitFileStatuses } from "../../features/source-control/hooks/useGitFileStatuses";
import { useProjectDiffStats } from "../../features/source-control/hooks/useProjectDiffStats";

type Options = {
  gitRoot: string;
  activeSessionId?: string;
  remoteProject: boolean;
  inset: boolean;
  inProject: boolean;
  tab: SidebarTab;
  panelOpen: boolean;
  explorerRootLabel?: string;
  rightPanel?: {
    host: HTMLElement | null;
    open: boolean;
    tab: RightPanelTab;
    onTabChange: (tab: RightPanelTab) => void;
  };
};

/**
 * The project panes' data: the shell task list and history, explorer git
 * statuses and the Changes diff stats, plus which pane the sidebar shows.
 */
export function useSidebarPanes({
  gitRoot,
  activeSessionId,
  remoteProject,
  inset,
  inProject,
  tab,
  panelOpen,
  explorerRootLabel,
  rightPanel,
}: Options) {
  const { t } = useLocale();
  // Shell tasks live in the project, so the right panel reads them once for
  // the whole sidebar and keeps them while the panel is closed.
  const shellTasksEnabled = !remoteProject && inset;
  const shellTasks = useBackgroundShells(
    shellTasksEnabled ? gitRoot : null,
    shellTasksEnabled,
  );
  const paneHost = inset ? rightPanel : undefined;
  const paneTab: SidebarTab | RightPanelTab | null = paneHost
    ? paneHost.open && inProject
      ? paneHost.tab
      : null
    : tab;
  const panesOpen = paneHost ? paneTab != null : panelOpen;
  // The Tasks tab shows a quiet dot when a command finished while it was
  // closed, so a short run does not pass unnoticed.
  const finishedTaskIds = useMemo(
    () =>
      shellTasks.tasks
        .filter((task) => !isShellRunning(task))
        .map((task) => task.id),
    [shellTasks.tasks],
  );
  const finishedTaskKey = finishedTaskIds.join(",");
  const [seenFinishedTasks, setSeenFinishedTasks] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const unseenFinishedTasks = finishedTaskIds.some(
    (id) => !seenFinishedTasks.has(id),
  );
  useEffect(() => {
    if (paneTab !== "tasks" || finishedTaskKey === "") return;
    setSeenFinishedTasks(new Set(finishedTaskKey.split(",")));
  }, [paneTab, finishedTaskKey]);
  // The tab also lists the session's earlier commands, including the quick
  // ones the running list never sees. Only read while the tab is open.
  const sessionShellHistory = useSessionShellHistory(
    gitRoot,
    activeSessionId ?? null,
    !remoteProject && paneTab === "tasks",
  );
  const explorer = useRef<{ cwd: string; rootLabel?: string } | null>(null);
  if (panesOpen && paneTab === "files") {
    explorer.current = { cwd: gitRoot, rootLabel: explorerRootLabel };
  }
  const gitStatuses = useGitFileStatuses(
    gitRoot,
    panesOpen && paneTab === "files",
  );
  const changeStats = useProjectDiffStats(gitRoot, panesOpen);

  const changeAdditions = changeStats?.additions ?? 0;
  const changeDeletions = changeStats?.deletions ?? 0;
  const hasChanges = (changeStats?.files ?? 0) > 0;
  const hasChangeStats = changeAdditions > 0 || changeDeletions > 0;
  const changesLabel = hasChangeStats
    ? [
        t("git.panel.title"),
        changeAdditions > 0 ? `+${changeAdditions}` : "",
        changeDeletions > 0 ? `-${changeDeletions}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : t("git.panel.title");

  return {
    paneHost,
    paneTab,
    panesOpen,
    shellTasks,
    unseenFinishedTasks,
    sessionShellHistory,
    explorer,
    gitStatuses,
    changeStats,
    changeAdditions,
    changeDeletions,
    hasChanges,
    hasChangeStats,
    changesLabel,
  };
}

export type SidebarPanes = ReturnType<typeof useSidebarPanes>;
