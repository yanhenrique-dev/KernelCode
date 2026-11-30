import { useEffect, useMemo } from "react";
import { APP_VIEW_KEYS } from "../../features/workspace/model/appViewTabs";
import type { Tab } from "../../features/workspace/model/titleTab";
import { basename } from "../../platform/tauri/fs";
import { getCurrentWindow } from "../../platform/tauri/window";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  tabs: readonly Tab[];
  activeId: string;
  cwd: string;
  t: Translate;
};

/** Names the OS window after the active tab and its project. */
export function useWindowTitle({ tabs, activeId, cwd, t }: Options): string {
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeId),
    [activeId, tabs],
  );
  const systemTitle = useMemo(() => {
    const activeName = activeTab
      ? activeTab.appView
        ? t(APP_VIEW_KEYS[activeTab.appView])
        : activeTab.mono
          ? activeTab.title
          : activeTab.files[0]
            ? basename(activeTab.files[0])
            : activeTab.project
      : "";
    const project = cwd ? basename(cwd) : "";
    if (activeName && project && activeName !== project) {
      return `${activeName} — ${project} — KernelCode`;
    }
    if (project) {
      return `${project} — KernelCode`;
    }
    return "KernelCode";
  }, [activeTab, cwd, t]);

  useEffect(() => {
    document.title = systemTitle;
    try {
      void getCurrentWindow()
        .setTitle(systemTitle)
        .catch(() => undefined);
    } catch {
      // A window that is already gone cannot own the title; nothing to undo.
    }
  }, [systemTitle]);

  return systemTitle;
}
