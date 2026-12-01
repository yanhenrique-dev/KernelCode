import type { RecentProject } from "../../features/projects/model/recents";
import { MOD } from "../../platform/tauri/platform";
import { useLocale } from "../../shared/lib/locale";
import { Inbox, Plus, Search, StickyNote, Zap } from "../../shared/ui/icons";
import { IconButton } from "../../shared/ui/IconButton";
import { useRailInboxMenu } from "./SidebarProjectRailInboxMenu";
import {
  SearchableProjectPickerWithMenu,
  type RemoveProjectHandler,
} from "./SidebarProjectRailPicker";

export type { RemoveProjectHandler } from "./SidebarProjectRailPicker";
export { CompactProjectRail } from "./SidebarProjectRailCompact";

export function SidebarProjectPicker({
  cwd,
  recents,
  busy,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onNew,
  onSearch,
  onOpenInbox,
  onOpenNotificationSettings,
  onOpenNotes,
  onOpenAutomations,
  searchActive = false,
  inboxActive = false,
  notesActive = false,
  automationsActive = false,
  inboxUnseen = false,
}: {
  cwd: string;
  recents: RecentProject[];
  busy: boolean;
  onSelectProject: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: RemoveProjectHandler;
  onNew?: () => string | void;
  onSearch?: () => void;
  onOpenInbox?: () => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onOpenNotes?: () => void;
  onOpenAutomations?: () => void;
  searchActive?: boolean;
  inboxActive?: boolean;
  notesActive?: boolean;
  automationsActive?: boolean;
  inboxUnseen?: boolean;
}) {
  const { t } = useLocale();
  const inboxMenu = useRailInboxMenu({
    cwd,
    recents,
    onOpenNotificationSettings,
  });
  return (
    <div
      className="flex h-9 items-center gap-0.5 border-b border-stroke px-2"
      data-tauri-drag-region="deep"
    >
      <SearchableProjectPickerWithMenu
        cwd={cwd}
        recents={recents}
        busy={busy}
        className="flex-1"
        onSelectProject={onSelectProject}
        onOpenProject={onOpenProject}
        onRemoveProject={onRemoveProject}
        onOpenNotificationSettings={onOpenNotificationSettings}
      />
      <div className="ml-auto flex items-center">
        {onNew ? (
          <IconButton label={t("shell.title.new_session")} onClick={onNew}>
            <Plus className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onSearch ? (
          <IconButton
            label={`${t("shell.project.search")} (${MOD}K)`}
            active={searchActive}
            onClick={onSearch}
          >
            <Search className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onOpenInbox ? (
          <IconButton
            label={
              inboxUnseen ? t("shell.project.inbox_new") : t("shell.menu.inbox")
            }
            active={inboxActive}
            onClick={onOpenInbox}
            onOpenContextMenu={inboxMenu.open}
          >
            <span className="relative">
              <Inbox className="size-3.5" strokeWidth={1.75} />
              {inboxUnseen ? (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-accent"
                />
              ) : null}
            </span>
          </IconButton>
        ) : null}
        {onOpenNotes ? (
          <IconButton
            label={t("shell.sidebar.notes")}
            active={notesActive}
            onClick={onOpenNotes}
          >
            <StickyNote className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onOpenAutomations ? (
          <IconButton
            label={t("shell.sidebar.automations")}
            active={automationsActive}
            onClick={onOpenAutomations}
          >
            <Zap className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
      </div>
      {inboxMenu.element}
    </div>
  );
}
