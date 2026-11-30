import { useCallback, useState } from "react";
import type { CollapsedProjectRailMode } from "../../features/settings/model/settings";

export type SidebarRailPorts = {
  loadProjectRailOpen: () => boolean;
  loadSessionSidebarOpen: () => boolean;
  loadCollapsedProjectRailMode: () => CollapsedProjectRailMode;
  saveProjectRailOpen: (open: boolean) => void;
  saveSessionSidebarOpen: (open: boolean) => void;
};

/**
 * Open state of the project rail and session sidebar, plus the rail's
 * collapsed mode. Persistence is injected as ports so this hook does not add
 * another importer of the settings models (the architecture ratchet is at
 * its ceiling). The inset layout routes its primary toggle here.
 */
export function useSidebarRailState(ports: SidebarRailPorts) {
  const { saveProjectRailOpen, saveSessionSidebarOpen } = ports;
  const [projectRailOpen, setProjectRailOpen] = useState(
    ports.loadProjectRailOpen,
  );
  const [sessionSidebarOpen, setSessionSidebarOpen] = useState(
    ports.loadSessionSidebarOpen,
  );
  const [collapsedProjectRailMode, setCollapsedProjectRailMode] =
    useState<CollapsedProjectRailMode>(ports.loadCollapsedProjectRailMode);

  const toggleSessionSidebar = useCallback(() => {
    setSessionSidebarOpen((open) => {
      const next = !open;
      saveSessionSidebarOpen(next);
      return next;
    });
  }, [saveSessionSidebarOpen]);

  const toggleProjectRail = useCallback(() => {
    setProjectRailOpen((open) => {
      const next = !open;
      saveProjectRailOpen(next);
      return next;
    });
  }, [saveProjectRailOpen]);

  return {
    projectRailOpen,
    sessionSidebarOpen,
    collapsedProjectRailMode,
    setCollapsedProjectRailMode,
    toggleSessionSidebar,
    toggleProjectRail,
  };
}
