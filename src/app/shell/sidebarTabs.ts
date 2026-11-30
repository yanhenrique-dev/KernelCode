import type { LocaleKey } from "../../shared/lib/locale";
import type {
  RightPanelTab,
  SidebarTabId,
} from "../../features/settings/model/appearance";

/** Labels shared by the rail tabs and the inset sidebar's right panel. */
export const TAB_LABELS: Record<SidebarTabId | RightPanelTab, LocaleKey> = {
  sessions: "shell.sidebar.sessions",
  inbox: "shell.sidebar.inbox",
  files: "shell.sidebar.explorer",
  changes: "shell.sidebar.changes",
  graph: "shell.session.history",
  tasks: "shell.sidebar.tasks",
};
