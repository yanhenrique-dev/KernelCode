import type { MouseEvent } from "react";
import { useLocale } from "../../shared/lib/locale";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";
import { MOD } from "../../platform/tauri/platform";
import { File, Inbox, Search, Settings, Zap } from "../../shared/ui/icons";
import { toggleProjectPin } from "../../features/projects/model/recents";
import { updateProjectGroup } from "../../features/projects/model/projectGroups";
import { LiveAgentsPreview } from "../../features/sessions/ui/LiveAgentsPreview";
import type { LiveAgent } from "../../features/sessions/model/liveAgents";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";
import { RailAction, RailSearch } from "./RailAction";
import { MonoRailSection, type MonoRailProps } from "./MonoRailSection";
import { ProjectGroupSection } from "./ProjectRailGroupSection";
import { ProjectSection, ProjectSectionHeader } from "./ProjectRailSections";
import { ScrollPill } from "../../shared/ui/ScrollPill";
import { SidebarUpdateFooter } from "./SidebarUpdate";
import type { ProjectRailModel } from "./useProjectRailModel";

type BodyProps = {
  model: ProjectRailModel;
  visible: boolean;
  cwd: string;
  monos?: MonoRailProps;
  searchActive: boolean;
  onSearch?: () => void;
  inboxUnseen: boolean;
  inboxActive: boolean;
  onOpenInbox?: () => void;
  onOpenInboxMenu: (x: number, y: number) => void;
  notesEnabled: boolean;
  onOpenNotes?: () => void;
  notesActive: boolean;
  onOpenAutomations?: () => void;
  automationsActive: boolean;
  onOpenProject: () => void;
  onSelectProject: (path: string) => void;
  onProjectContextMenu: (
    path: string,
    event: MouseEvent<HTMLElement>,
  ) => void;
  onOpenProjectMenu: (path: string, x: number, y: number) => void;
  onCreateGroup: (x: number, y: number) => void;
  onOpenGroupMenu: (id: string, x: number, y: number) => void;
  liveAgents: LiveAgent[];
  activeSessionId?: string;
  onSelectAgent?: (sessionId: string) => void;
  updateNotice: InstalledUpdate | null;
  onOpenWhatsNew?: (version: string) => void;
  onDismissUpdate?: () => void;
  onOpenSettings?: () => void;
};

/** Everything above the rail's resize handle: actions, project lists, agents,
 * update notice, and the settings button. */
export function ProjectRailBody({
  model,
  visible,
  cwd,
  monos,
  searchActive,
  onSearch,
  inboxUnseen,
  inboxActive,
  onOpenInbox,
  onOpenInboxMenu,
  notesEnabled,
  onOpenNotes,
  notesActive,
  onOpenAutomations,
  automationsActive,
  onOpenProject,
  onSelectProject,
  onProjectContextMenu,
  onOpenProjectMenu,
  onCreateGroup,
  onOpenGroupMenu,
  liveAgents,
  activeSessionId,
  onSelectAgent,
  updateNotice,
  onOpenWhatsNew,
  onDismissUpdate,
  onOpenSettings,
}: BodyProps) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  // Another view in the main area means no project row is the current one.
  const otherViewActive =
    searchActive ||
    inboxActive ||
    notesActive ||
    automationsActive ||
    !!monos?.activeId;

  return (
    <>
      <div className="flex shrink-0 flex-col gap-px px-2 pb-2 pt-0.5">
        <RailSearch
          label={t("shell.project.search")}
          icon={Search}
          onClick={onSearch}
          active={searchActive}
          shortcut={`${MOD}K`}
          ariaLabel={t("shell.sidebar.search_keys", {
            keys: `${MOD}K`,
          })}
        />
        <div className="mt-0.5" />
        <RailAction
          label={t("shell.menu.inbox")}
          icon={Inbox}
          onClick={onOpenInbox}
          onOpenContextMenu={onOpenInboxMenu}
          active={inboxActive}
          dot={inboxUnseen}
          ariaLabel={
            inboxUnseen
              ? t("shell.project.inbox_new")
              : t("shell.project.inbox")
          }
        />
        {notesEnabled ? (
          <RailAction
            label={t("shell.menu.notes")}
            icon={File}
            onClick={onOpenNotes}
            active={notesActive}
            ariaLabel={t("shell.menu.notes")}
          />
        ) : null}
        <RailAction
          label={t("shell.project.automations")}
          icon={Zap}
          onClick={onOpenAutomations}
          active={automationsActive}
          ariaLabel={t("shell.project.automations")}
        />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={(el) => {
            lockOverscroll(el);
            model.scrollRef.current = el;
          }}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-none pb-2"
        >
          {monos ? <MonoRailSection {...monos} /> : null}

          {model.sections.pinned.length > 0 ? (
            <ProjectSection
              label={t("shell.project.pinned")}
              items={model.sections.pinned}
              muteStatuses={model.muteStatuses}
              cwd={cwd}
              busy={model.busy}
              statsEnabled={visible}
              sortable={model.pinnedSortable}
              pinned
              searchActive={otherViewActive}
              onSelect={onSelectProject}
              onTogglePin={toggleProjectPin}
              onContextMenu={onProjectContextMenu}
              onOpenMenu={onOpenProjectMenu}
              look={model.look}
            />
          ) : null}

          {model.projectGroups.length > 0 ? (
            <div className="mb-2 shrink-0">
              <ProjectSectionHeader
                label={t("shell.project.groups")}
                onAddGroup={onCreateGroup}
              />
              <div className="flex flex-col gap-px px-2">
                {model.groupedProjectSections.grouped.map(({ group, items }) => (
                  <ProjectGroupSection
                    key={group.id}
                    group={group}
                    groupSortable={model.groupSortable}
                    items={items}
                    muteStatuses={model.muteStatuses}
                    cwd={cwd}
                    busy={model.busy}
                    statsEnabled={visible}
                    searchActive={otherViewActive}
                    onSelect={onSelectProject}
                    onTogglePin={toggleProjectPin}
                    onContextMenu={onProjectContextMenu}
                    onOpenMenu={onOpenProjectMenu}
                    onReorder={model.onReorderProjects}
                    onToggleCollapsed={() =>
                      updateProjectGroup(group.id, (current) => ({
                        ...current,
                        collapsed: !current.collapsed,
                      }))
                    }
                    onOpenGroupMenu={(x, y) =>
                      onOpenGroupMenu(group.id, x, y)
                    }
                    look={model.look}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <ProjectSection
            label={t("shell.rail.projects")}
            items={model.groupedProjectSections.ungrouped}
            muteStatuses={model.muteStatuses}
            emptyLabel={
              model.sections.projects.length === 0 &&
              model.projectGroups.length === 0
                ? t("shell.project.no_projects")
                : undefined
            }
            onAdd={onOpenProject}
            cwd={cwd}
            busy={model.busy}
            statsEnabled={visible}
            sortable={model.projectSortable}
            pinned={false}
            searchActive={otherViewActive}
            onSelect={onSelectProject}
            onTogglePin={toggleProjectPin}
            onContextMenu={onProjectContextMenu}
            onOpenMenu={onOpenProjectMenu}
            look={model.look}
          />
        </div>
        <ScrollPill targetRef={model.scrollRef} />
      </div>
      <LiveAgentsPreview
        agents={liveAgents}
        activeSessionId={activeSessionId}
        onSelect={onSelectAgent}
        groupLabels={model.look.groupLabels}
        groupColors={model.look.groupColors}
        groupCustomColors={model.look.groupCustomColors}
        groupMascots={model.look.groupMascots}
      />
      <SidebarUpdateFooter
        update={updateNotice}
        onOpenWhatsNew={onOpenWhatsNew}
        onDismissUpdate={onDismissUpdate}
      />
      <div className="flex shrink-0 flex-col gap-px p-2">
        <RailAction
          label={t("shell.title.settings")}
          icon={Settings}
          onClick={onOpenSettings}
          ariaLabel={t("project.rail.settings_keys", {
            keys: `${MOD},`,
          })}
        />
      </div>
    </>
  );
}
