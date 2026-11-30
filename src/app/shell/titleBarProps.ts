import type { ReactNode } from "react";
import type { RecentProject } from "../../features/projects/model/recents";
import type { PaneEdge } from "../../features/workspace/model/layout";
import type { MonoLook, MonoState } from "../../features/monos/model/mono";
import type { Tab } from "../../features/workspace/model/titleTab";

export type TitleBarProps = {
  tabs: Tab[];
  activeId: string;
  cwd: string;
  /**
   * The Mono filling the main area. It takes the tabs' place, and nothing
   * project-scoped belongs beside it.
   */
  mono?: { look: MonoLook; state: MonoState };
  /**
   * Takes the tabs' place, as the inset layout's Settings does with its
   * breadcrumb and actions.
   */
  content?: ReactNode;
  /** Shows or hides the Mono's overview panel beside its chat. */
  onToggleMonoOverview?: () => void;
  monoOverviewOpen?: boolean;
  onOpenMonoSettings?: () => void;
  /** The full-height Mono panel owns these while it is open. */
  hideWindowControls?: boolean;
  projectRailOpen?: boolean;
  sessionSidebarOpen?: boolean;
  /**
   * Spans the inset layout's outer glass, above the rail and the card, and
   * owns the rail toggle and history navigation in both rail states.
   */
  inset?: boolean;
  /** Inset layout: the right sidebar holding the project tools. */
  rightPanelOpen?: boolean;
  onToggleRightPanel?: () => void;
  /** The working tree has changes; dots the right panel toggle. */
  rightPanelDot?: boolean;
  /** An app view (Search, Inbox, Notes, Automations) is shown, which has no
   * project files beside it. */
  rightPanelUnavailable?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onToggleSidebar: () => void;
  onToggleSessionSidebar?: () => void;
  onSelect: (id: string) => void;
  onNewTerminal?: () => void;
  /** Inset layout: a new session, from the end of the tabs. Classic: the
      title bar's trailing +. */
  onNewSession?: () => void;
  /** Sidebar closed with a project: Go to File joins the trailing actions. */
  onGoToFile?: () => void;
  onOpenSettings?: () => void;
  onOpenInbox?: () => void;
  onOpenNotes?: () => void;
  onClose: (id: string) => void;
  onCloseMany: (ids: string[], fallbackId: string) => void;
  /** Closes the given tabs, keeping the active one as a blank session. */
  onCloseAll?: (ids: string[]) => void;
  onArchiveTab?: (id: string) => void;
  onDeleteTab?: (id: string) => void;
  onReorder: (ids: string[], movedId?: string) => void;
  onPlaceOnPane?: (tabId: string, targetId: string, edge: PaneEdge) => void;
  onPinFile?: (fileId: string) => void;
  recents?: RecentProject[];
  onSelectProject?: (path: string) => void;
};
