import { useLayoutEffect } from "react";
import { useLocale } from "../../shared/lib/locale";
import { useDragResize } from "../../shared/hooks/useDragResize";
import {
  loadProjectRailWidth,
  PROJECT_RAIL_WIDTH_DEFAULT,
  PROJECT_RAIL_WIDTH_MAX,
  PROJECT_RAIL_WIDTH_MIN,
  saveProjectRailWidth,
} from "../../features/settings/model/appearance";
import type { RecentProject } from "../../features/projects/model/recents";
import type { LiveAgent } from "../../features/sessions/model/liveAgents";
import type { SettingsSectionId } from "../../features/settings/model/settings";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";
import { ProjectRailBody } from "./ProjectRailBody";
import {
  ProjectRailHeader,
  ProjectRailResizeHandle,
  useProjectRailMenus,
} from "./ProjectRailChrome";
import { SettingsNav } from "./SettingsRail";
import { useProjectRailModel } from "./useProjectRailModel";
import type { MonoRailProps } from "./MonoRailSection";

/** Stable empty default: a new array each render invalidates the rail rows. */
const EMPTY_LIVE_AGENTS: LiveAgent[] = [];

type Props = {
  visible?: boolean;
  /** The inset layout's title bar carries the traffic lights and navigation. */
  headerless?: boolean;
  /**
   * A width shared with the pane this rail stands in for, as the inset
   * layout's Settings does with the sidebar: shown at it, resized into it.
   */
  sharedWidth?: {
    width: number;
    min: number;
    max: () => number;
    onCommit: (width: number) => void;
  };
  cwd: string;
  recents: RecentProject[];
  inboxUnseen?: boolean;
  busyPaths?: Iterable<string>;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onSearch?: () => void;
  searchActive?: boolean;
  onOpenInbox?: () => void;
  inboxActive?: boolean;
  notesEnabled?: boolean;
  onOpenNotes?: () => void;
  notesActive?: boolean;
  onOpenAutomations?: () => void;
  automationsActive?: boolean;
  onTogglePanel?: () => void;
  onSelectProject: (path: string) => void;
  onOpenProject: () => void;
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  liveAgents?: LiveAgent[];
  activeSessionId?: string;
  onSelectAgent?: (sessionId: string) => void;
  settingsOpen?: boolean;
  settingsSection?: SettingsSectionId;
  onOpenSettings?: () => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onSelectSettingsSection?: (section: SettingsSectionId) => void;
  onCloseSettings?: () => void;
  updateNotice?: InstalledUpdate | null;
  onOpenWhatsNew?: (version: string) => void;
  onDismissUpdate?: () => void;
  /** The Monos section above the projects; absent while Monos are off. */
  monos?: MonoRailProps;
};

export function ProjectRail({
  visible = true,
  headerless = false,
  sharedWidth,
  cwd,
  recents,
  inboxUnseen = false,
  busyPaths,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onSearch,
  searchActive = false,
  onOpenInbox,
  inboxActive = false,
  notesEnabled = true,
  onOpenNotes,
  notesActive = false,
  onOpenAutomations,
  automationsActive = false,
  onTogglePanel,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  liveAgents = EMPTY_LIVE_AGENTS,
  activeSessionId,
  onSelectAgent,
  settingsOpen = false,
  settingsSection = "general",
  onOpenSettings,
  onOpenNotificationSettings,
  onSelectSettingsSection,
  onCloseSettings,
  updateNotice = null,
  onOpenWhatsNew,
  onDismissUpdate,
  monos,
}: Props) {
  const { t } = useLocale();
  const resize = useDragResize({
    min: sharedWidth?.min ?? PROJECT_RAIL_WIDTH_MIN,
    max:
      sharedWidth?.max ??
      (() =>
        Math.min(PROJECT_RAIL_WIDTH_MAX, Math.floor(window.innerWidth * 0.35))),
    defaultWidth: PROJECT_RAIL_WIDTH_DEFAULT,
    initial: sharedWidth?.width ?? loadProjectRailWidth(),
    onCommit: sharedWidth?.onCommit ?? saveProjectRailWidth,
  });
  // The rail stays mounted while hidden, so it picks the shared width up
  // each time it is shown, before it paints.
  const sharedWidthValue = sharedWidth?.width;
  const { setPaneWidth } = resize;
  useLayoutEffect(() => {
    if (visible && sharedWidthValue != null) setPaneWidth(sharedWidthValue);
  }, [visible, sharedWidthValue, setPaneWidth]);
  const model = useProjectRailModel({ cwd, recents, busyPaths });
  const menus = useProjectRailMenus({
    visible,
    scrollRef: model.scrollRef,
    projectPaths: [...model.allProjects.keys()],
    onRemoveProject,
    onOpenNotificationSettings,
  });

  return (
    <nav
      ref={resize.setPaneRef}
      aria-label={t("shell.rail.projects")}
      className={`sidebar-glass relative shrink-0 flex-col border-r border-stroke ${visible ? "flex" : "hidden"}`}
    >
      {headerless ? null : (
        <ProjectRailHeader
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onGoBack={onGoBack}
          onGoForward={onGoForward}
          settingsOpen={settingsOpen}
          onTogglePanel={onTogglePanel}
        />
      )}

      {settingsOpen ? (
        <SettingsNav
          section={settingsSection}
          onSelect={(next) => onSelectSettingsSection?.(next)}
          onClose={() => onCloseSettings?.()}
        />
      ) : (
        <ProjectRailBody
          model={model}
          visible={visible}
          cwd={cwd}
          monos={monos}
          searchActive={searchActive}
          onSearch={onSearch}
          inboxUnseen={inboxUnseen}
          inboxActive={inboxActive}
          onOpenInbox={onOpenInbox}
          onOpenInboxMenu={menus.openInboxMenu}
          notesEnabled={notesEnabled}
          onOpenNotes={onOpenNotes}
          notesActive={notesActive}
          onOpenAutomations={onOpenAutomations}
          automationsActive={automationsActive}
          onOpenProject={onOpenProject}
          onSelectProject={onSelectProject}
          onProjectContextMenu={menus.openProjectContextMenu}
          onOpenProjectMenu={menus.projectMenu.open}
          onCreateGroup={menus.projectMenu.createGroup}
          onOpenGroupMenu={menus.projectMenu.openGroupMenu}
          liveAgents={liveAgents}
          activeSessionId={activeSessionId}
          onSelectAgent={onSelectAgent}
          updateNotice={updateNotice}
          onOpenWhatsNew={onOpenWhatsNew}
          onDismissUpdate={onDismissUpdate}
          onOpenSettings={onOpenSettings}
        />
      )}
      {menus.overlay}
      <ProjectRailResizeHandle
        headerless={headerless}
        width={resize.width}
        dragging={resize.dragging}
        label={t("picker.rail.resize")}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </nav>
  );
}
