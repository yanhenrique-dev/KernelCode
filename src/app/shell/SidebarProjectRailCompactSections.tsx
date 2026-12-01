import type { MonoStatus } from "../../features/monos/model/mono";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { useLocale } from "../../shared/lib/locale";
import {
  Chatting,
  FileScript,
  GitBranch,
  Inbox,
  type IconComponent,
} from "../../shared/ui/icons";
import { TAB_LABELS } from "./sidebarTabs";
import {
  CompactRailAction,
  CompactRailMono,
} from "./SidebarProjectRailActions";

type SidebarTab = SidebarTabId;

const COMPACT_TAB_ICONS: Record<SidebarTab, IconComponent> = {
  sessions: Chatting,
  inbox: Inbox,
  files: FileScript,
  changes: GitBranch,
};

type CompactRailMonoItem = {
  id: string;
  name: string;
  mascot: string;
  color: string;
  status: MonoStatus;
};

/** The pinned Monos shown above the project picker. */
export function CompactRailMonos({
  items,
  activeId,
  unseenCounts,
  onOpen,
}: {
  items: readonly CompactRailMonoItem[];
  activeId?: string;
  unseenCounts?: ReadonlyMap<string, number>;
  onOpen: (monoId: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      role="group"
      aria-label={t("monos.rail.label")}
      data-compact-rail-monos
      className="flex flex-col items-center gap-1.5"
    >
      {items.map((mono) => (
        <CompactRailMono
          key={mono.id}
          name={mono.name}
          mascot={mono.mascot}
          color={mono.color}
          status={mono.status}
          active={mono.id === activeId}
          unseen={mono.id === activeId ? 0 : (unseenCounts?.get(mono.id) ?? 0)}
          onClick={() => onOpen(mono.id)}
        />
      ))}
    </div>
  );
}

/** The workspace tabs, as vertical icon buttons. */
export function CompactRailTabs({
  tabs,
  activeTab,
  tabShown,
  workspaceActive,
  changesLabel,
  changeAdditions,
  changeDeletions,
  hasChanges,
  hasUnseenFinished,
  onTabChange,
}: {
  tabs: SidebarTab[];
  activeTab: SidebarTab;
  tabShown: boolean;
  workspaceActive: boolean;
  changesLabel: string;
  changeAdditions: number;
  changeDeletions: number;
  hasChanges: boolean;
  /** A session here finished a reply the user has not opened. */
  hasUnseenFinished: boolean;
  onTabChange: (tab: SidebarTab) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      role="tablist"
      aria-label={t("shell.sidebar.workspace")}
      aria-orientation="vertical"
      className="flex flex-col items-center gap-1.5"
    >
      {tabs.map((itemId) => (
        <CompactRailAction
          key={itemId}
          tab
          label={
            itemId === "changes"
              ? changesLabel
              : itemId === "sessions" && hasUnseenFinished
                ? t("shell.sidebar.sessions_new_replies")
                : t(TAB_LABELS[itemId])
          }
          tipLabel={t(TAB_LABELS[itemId])}
          diff={
            itemId === "changes"
              ? { additions: changeAdditions, deletions: changeDeletions }
              : undefined
          }
          icon={COMPACT_TAB_ICONS[itemId]}
          active={workspaceActive && tabShown && activeTab === itemId}
          dot={
            (itemId === "changes" && hasChanges) ||
            (itemId === "sessions" && hasUnseenFinished)
          }
          onClick={() => onTabChange(itemId)}
        />
      ))}
    </div>
  );
}
