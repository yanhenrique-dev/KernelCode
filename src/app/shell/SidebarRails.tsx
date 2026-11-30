import type { ComponentProps } from "react";

import { ProjectRail } from "./ProjectRail";
import { projectPathBusy } from "./projectPathBusy";
import { CompactProjectRail } from "./SidebarProjectRail";

type CompactProps = ComponentProps<typeof CompactProjectRail>;
type ProjectProps = ComponentProps<typeof ProjectRail>;

type Props = {
  compactVisible: boolean;
  projectMounted: boolean;
  projectVisible: boolean;
  inset: boolean;
  sharedWidth: ProjectProps["sharedWidth"];
  cwd: CompactProps["cwd"];
  recents: CompactProps["recents"];
  busyProjectPaths: ProjectProps["busyPaths"];
  visibleTabs: CompactProps["tabs"];
  tab: CompactProps["activeTab"];
  panelOpen: CompactProps["tabShown"];
  changesLabel: CompactProps["changesLabel"];
  changeAdditions: CompactProps["changeAdditions"];
  changeDeletions: CompactProps["changeDeletions"];
  hasChanges: CompactProps["hasChanges"];
  hasUnseenFinished: CompactProps["hasUnseenFinished"];
  inboxUnseen: CompactProps["inboxUnseen"];
  onSelectProject: CompactProps["onSelectProject"];
  onOpenProject: CompactProps["onOpenProject"];
  onRemoveProject: CompactProps["onRemoveProject"];
  onCompactTabPick: CompactProps["onTabChange"];
  onSearch: CompactProps["onSearch"];
  searchActive: CompactProps["searchActive"];
  onOpenInbox: CompactProps["onOpenInbox"];
  inboxActive: CompactProps["inboxActive"];
  onOpenNotificationSettings: CompactProps["onOpenNotificationSettings"];
  notesEnabled: ProjectProps["notesEnabled"];
  onOpenNotes: CompactProps["onOpenNotes"];
  notesActive: CompactProps["notesActive"];
  onOpenAutomations: CompactProps["onOpenAutomations"];
  automationsActive: CompactProps["automationsActive"];
  onOpenSettings: CompactProps["onOpenSettings"];
  onToggleProjectRail: CompactProps["onTogglePanel"];
  onGoBack: CompactProps["onLeaveActive"];
  onGoForward: ProjectProps["onGoForward"];
  canGoBack: ProjectProps["canGoBack"];
  canGoForward: ProjectProps["canGoForward"];
  titleBarAbove: CompactProps["titleBarAbove"];
  railMonos: CompactProps["monos"];
  monoViewActive: CompactProps["monoViewActive"];
  liveAgents: ProjectProps["liveAgents"];
  activeSessionId: ProjectProps["activeSessionId"];
  onSelectAgent: ProjectProps["onSelectAgent"];
  settingsOpen: ProjectProps["settingsOpen"];
  settingsSection: ProjectProps["settingsSection"];
  onSelectSettingsSection: ProjectProps["onSelectSettingsSection"];
  onCloseSettings: ProjectProps["onCloseSettings"];
  updateNotice: ProjectProps["updateNotice"];
  onOpenWhatsNew: ProjectProps["onOpenWhatsNew"];
  onDismissUpdate: ProjectProps["onDismissUpdate"];
};

/** The compact rail and the full project rail, mounted side by side. */
export function SidebarRails({
  compactVisible,
  projectMounted,
  projectVisible,
  inset,
  sharedWidth,
  cwd,
  recents,
  busyProjectPaths,
  visibleTabs,
  tab,
  panelOpen,
  changesLabel,
  changeAdditions,
  changeDeletions,
  hasChanges,
  hasUnseenFinished,
  inboxUnseen,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onCompactTabPick,
  onSearch,
  searchActive,
  onOpenInbox,
  inboxActive,
  onOpenNotificationSettings,
  notesEnabled,
  onOpenNotes,
  notesActive,
  onOpenAutomations,
  automationsActive,
  onOpenSettings,
  onToggleProjectRail,
  onGoBack,
  onGoForward,
  canGoBack,
  canGoForward,
  titleBarAbove,
  railMonos,
  monoViewActive,
  liveAgents,
  activeSessionId,
  onSelectAgent,
  settingsOpen,
  settingsSection,
  onSelectSettingsSection,
  onCloseSettings,
  updateNotice,
  onOpenWhatsNew,
  onDismissUpdate,
}: Props) {
  return (
    <>
      {compactVisible ? (
        <CompactProjectRail
          cwd={cwd}
          recents={recents}
          busy={projectPathBusy(busyProjectPaths, cwd)}
          tabs={visibleTabs}
          activeTab={tab}
          tabShown={panelOpen}
          changesLabel={changesLabel}
          changeAdditions={changeAdditions}
          changeDeletions={changeDeletions}
          hasChanges={hasChanges}
          hasUnseenFinished={hasUnseenFinished}
          inboxUnseen={inboxUnseen}
          onSelectProject={onSelectProject}
          onOpenProject={onOpenProject}
          onRemoveProject={onRemoveProject}
          onTabChange={onCompactTabPick}
          onSearch={onSearch}
          searchActive={searchActive}
          onOpenInbox={onOpenInbox}
          inboxActive={inboxActive}
          onOpenNotificationSettings={onOpenNotificationSettings}
          onOpenNotes={notesEnabled ? onOpenNotes : undefined}
          notesActive={notesActive}
          onOpenAutomations={onOpenAutomations}
          automationsActive={automationsActive}
          onOpenSettings={onOpenSettings}
          onTogglePanel={onToggleProjectRail}
          onLeaveActive={onGoBack}
          titleBarAbove={titleBarAbove}
          monos={railMonos}
          monoViewActive={monoViewActive}
        />
      ) : null}
      {projectMounted && onSelectProject && onOpenProject ? (
        <ProjectRail
          visible={projectVisible}
          headerless={inset}
          // In Settings the inset sidebar's width carries over.
          sharedWidth={inset ? sharedWidth : undefined}
          cwd={cwd}
          recents={recents}
          inboxUnseen={inboxUnseen}
          busyPaths={busyProjectPaths}
          liveAgents={liveAgents}
          activeSessionId={activeSessionId}
          onSelectAgent={onSelectAgent}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onGoBack={onGoBack}
          onGoForward={onGoForward}
          onSearch={onSearch}
          searchActive={searchActive}
          onOpenInbox={onOpenInbox}
          inboxActive={inboxActive}
          notesEnabled={notesEnabled}
          onOpenNotes={onOpenNotes}
          notesActive={notesActive}
          onOpenAutomations={onOpenAutomations}
          automationsActive={automationsActive}
          onTogglePanel={onToggleProjectRail}
          onSelectProject={onSelectProject}
          onOpenProject={onOpenProject}
          onRemoveProject={onRemoveProject}
          settingsOpen={settingsOpen}
          settingsSection={settingsSection}
          onOpenSettings={onOpenSettings}
          onOpenNotificationSettings={onOpenNotificationSettings}
          onSelectSettingsSection={onSelectSettingsSection}
          onCloseSettings={onCloseSettings}
          updateNotice={updateNotice}
          onOpenWhatsNew={onOpenWhatsNew}
          onDismissUpdate={onDismissUpdate}
          monos={railMonos}
        />
      ) : null}
    </>
  );
}
