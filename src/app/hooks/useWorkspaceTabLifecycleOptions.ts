import type { Dispatch, RefObject, SetStateAction } from "react";

import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import type { WorkspaceTabCloseScope } from "../../features/workspace/model/workspaceTabGroups";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

export type WorkspaceTabLifecycleOptions = {
  activeTab: WorkspaceTab | undefined;
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  activeTabIdRef: RefObject<string>;
  dirtyFilesRef: RefObject<Set<string>>;
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  insetLayoutRef: RefObject<boolean>;
  monoViewIdRef: RefObject<string | null>;
  tabCloseScope: WorkspaceTabCloseScope;
  tabWorktreeOf: (tab: WorkspaceTab) => string | null;
  tabWorkspace: (
    tab: WorkspaceTab,
    sessions: readonly Session[],
  ) => string | null | undefined;
  projectCwd: string;
  sidebarCwd: string;
  closeMonoView: () => void;
  onCloseTab: (
    id: string,
    options?: { confirmedTerminalIds?: string[] },
  ) => void;
  onCloseTabs: (
    ids: string[],
    fallbackId: string,
    options?: { confirmed?: boolean },
  ) => void;
  onCloseFile: (paneId: string, fileId: string) => void;
  persistSession: (session: Session | undefined) => void;
  rememberRemoteSession: (id: string) => void;
  rememberRemotePendingWorktree: (id: string) => void;
  refreshHistory: (cwd: string) => void;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  confirmDiscard: (message: string) => Promise<boolean>;
};
