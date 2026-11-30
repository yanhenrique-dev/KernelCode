import { type ComponentProps } from "react";

import type { InboxSessionPortal } from "../../features/inbox/ui/InboxDiscussionPanel";
import type { Session } from "../../features/sessions/model/session";
import { SessionPane } from "../../features/sessions/ui/SessionPane";
import { SessionSurface } from "../../features/sessions/ui/SessionSurface";
import type { AppView } from "../../features/workspace/model/appViewTabs";
import { AppViewSurface } from "../../features/workspace/ui/AppViewSurface";
import { lazySurface } from "../../shared/ui/lazySurface";
import type { WorkspaceSessionPaneProps } from "./WorkspaceTabStack";

export const SearchView = lazySurface(
  async () => {
    const module = await import("../../features/search/ui/SearchView");
    return { default: module.SearchView };
  },
  { suspense: false },
);
export const SettingsView = lazySurface(
  async () => {
    const module = await import("../../features/settings/ui/SettingsView");
    return { default: module.SettingsView };
  },
  { suspense: false },
);
export const InboxView = lazySurface(
  async () => {
    const module = await import("../../features/inbox/ui/InboxView");
    return { default: module.InboxView };
  },
  { suspense: false },
);
export const NotesView = lazySurface(
  async () => {
    const module = await import("../../features/notes/ui/NotesView");
    return { default: module.NotesView };
  },
  { suspense: false },
);
export const AutomationsView = lazySurface(
  async () => {
    const module = await import("../../features/automations/ui/AutomationsView");
    return { default: module.AutomationsView };
  },
  { suspense: false },
);

type SearchProps = ComponentProps<typeof SearchView>;
type InboxProps = ComponentProps<typeof InboxView>;
type NotesProps = ComponentProps<typeof NotesView>;
type AutomationsProps = ComponentProps<typeof AutomationsView>;
type SettingsProps = ComponentProps<typeof SettingsView>;

type Props = {
  insetLayout: boolean;
  openAppViews: readonly AppView[];
  notesEnabled: boolean;
  searchOpen: boolean;
  inboxOpen: boolean;
  notesOpen: boolean;
  automationsOpen: boolean;
  settingsOpen: boolean;
  recents: SearchProps["recents"];
  projectRailOpen: boolean;
  compactProjectRail: boolean;
  onToggleSidebar: SearchProps["onToggleSidebar"];
  gitCwd: string;
  sidebarCwd: string;
  projectCwd: string;
  appViewScope: InboxProps["scopeProject"];
  projectHistory: SearchProps["history"];
  searchFocusToken: SearchProps["focusToken"];
  sessions: Session[];
  inboxSessions: InboxProps["sessions"];
  repairSessions: InboxProps["repairSessions"];
  onRepairChecks: InboxProps["onRepairChecks"];
  inboxAskPortal: InboxSessionPortal | null;
  composerFocused: boolean;
  composerFocusToken: number;
  sessionProps: WorkspaceSessionPaneProps;
  notesSessionId?: string;
  onLeaveSearch: SearchProps["onClose"];
  onOpenFile: SearchProps["onOpenFile"];
  onOpenSearchSession: SearchProps["onOpenSession"];
  onOpenProject: SearchProps["onOpenProject"];
  onLeaveInbox: InboxProps["onClose"];
  onStartInboxItem: InboxProps["onStart"];
  onAskInboxItem: InboxProps["onAsk"];
  onRestartInboxAsk: InboxProps["onAskRestart"];
  onAskMount: InboxProps["onAskMount"];
  onOpenInboxSession: InboxProps["onOpenSession"];
  onOpenInboxIntegrations: InboxProps["onOpenIntegrations"];
  onLeaveNotes: NotesProps["onClose"];
  onLeaveAutomations: AutomationsProps["onClose"];
  onLaunchAutomation: AutomationsProps["onLaunch"];
  onOpenAutomationSession: AutomationsProps["onOpenSession"];
  settingsSection: SettingsProps["section"];
  settingsAnchor: SettingsProps["anchor"];
  notificationProjectPath: SettingsProps["notificationProjectPath"];
  notificationSettingsRequest: SettingsProps["notificationSettingsRequest"];
  settingsHeaderHost: SettingsProps["headerHost"];
  onCloseSettings: SettingsProps["onClose"];
  onSelectSettingsSection: SettingsProps["onSelectSection"];
  onOpenArchivedSession: SettingsProps["onOpenSession"];
  onArchiveHistorySession: SettingsProps["onArchiveSession"];
  onDeleteHistorySession: SettingsProps["onDeleteSession"];
  onRestoreProject: SettingsProps["onRestoreProject"];
  onDeleteProject: SettingsProps["onDeleteProject"];
  onOpenWhatsNew: SettingsProps["onOpenWhatsNew"];
  collapsedProjectRailMode: SettingsProps["collapsedProjectRailMode"];
  onCollapsedProjectRailModeChange: SettingsProps["onCollapsedProjectRailModeChange"];
  onRemoveWorktree: SettingsProps["onRemoveWorktree"];
  onCheckWorktreeRemoval: SettingsProps["onCheckWorktreeRemoval"];
  onDeleteWorktreeSessions: SettingsProps["onDeleteWorktreeSessions"];
  sidebarHistory: SettingsProps["sessions"];
};

/**
 * The app-level surfaces that stack above the workspace: Search, Inbox (and
 * its ask panes), Notes, Automations and Settings.
 */
export function WorkspaceAppViews({
  insetLayout,
  openAppViews,
  notesEnabled,
  searchOpen,
  inboxOpen,
  notesOpen,
  automationsOpen,
  settingsOpen,
  recents,
  projectRailOpen,
  compactProjectRail,
  onToggleSidebar,
  gitCwd,
  sidebarCwd,
  projectCwd,
  appViewScope,
  projectHistory,
  searchFocusToken,
  sessions,
  inboxSessions,
  repairSessions,
  onRepairChecks,
  inboxAskPortal,
  composerFocused,
  composerFocusToken,
  sessionProps,
  notesSessionId,
  onLeaveSearch,
  onOpenFile,
  onOpenSearchSession,
  onOpenProject,
  onLeaveInbox,
  onStartInboxItem,
  onAskInboxItem,
  onRestartInboxAsk,
  onAskMount,
  onOpenInboxSession,
  onOpenInboxIntegrations,
  onLeaveNotes,
  onLeaveAutomations,
  onLaunchAutomation,
  onOpenAutomationSession,
  settingsSection,
  settingsAnchor,
  notificationProjectPath,
  notificationSettingsRequest,
  settingsHeaderHost,
  onCloseSettings,
  onSelectSettingsSection,
  onOpenArchivedSession,
  onArchiveHistorySession,
  onDeleteHistorySession,
  onRestoreProject,
  onDeleteProject,
  onOpenWhatsNew,
  collapsedProjectRailMode,
  onCollapsedProjectRailModeChange,
  onRemoveWorktree,
  onCheckWorktreeRemoval,
  onDeleteWorktreeSessions,
  sidebarHistory,
}: Props) {
  const besideRail = insetLayout || projectRailOpen || compactProjectRail;

  return (
    <>
      {searchOpen || (insetLayout && openAppViews.includes("search")) ? (
        <AppViewSurface active={searchOpen}>
          <SearchView
            tabbed={insetLayout}
            open={searchOpen}
            cwd={gitCwd}
            recents={recents}
            history={projectHistory}
            sessions={sessions.filter((session) => !session.inboxAsk)}
            focusToken={searchFocusToken}
            besideRail={besideRail}
            onClose={onLeaveSearch}
            onToggleSidebar={onToggleSidebar}
            onOpenFile={onOpenFile}
            onOpenSession={onOpenSearchSession}
            onOpenProject={onOpenProject}
          />
        </AppViewSurface>
      ) : null}
      <div className="hidden" aria-hidden inert>
        {sessions
          .filter((session) => session.inboxAsk)
          .map((session) => {
            const visible =
              inboxOpen && inboxAskPortal?.sessionId === session.id;
            return (
              <SessionSurface
                key={session.id}
                host={visible ? inboxAskPortal.host : undefined}
              >
                <SessionPane
                  {...sessionProps}
                  session={session}
                  visible={visible}
                  focused={visible}
                  inSplit={false}
                  composerFocused={composerFocused}
                  composerFocusToken={composerFocusToken}
                />
              </SessionSurface>
            );
          })}
      </div>
      {inboxOpen || (insetLayout && openAppViews.includes("inbox")) ? (
        <AppViewSurface active={inboxOpen}>
          <InboxView
            tabbed={insetLayout}
            active={inboxOpen}
            cwd={sidebarCwd}
            scopeProject={appViewScope}
            recents={recents}
            besideRail={besideRail}
            onClose={onLeaveInbox}
            onToggleSidebar={onToggleSidebar}
            onStart={onStartInboxItem}
            onAsk={onAskInboxItem}
            onAskRestart={onRestartInboxAsk}
            onAskMount={onAskMount}
            sessions={inboxSessions}
            repairSessions={repairSessions}
            onRepairChecks={onRepairChecks}
            onOpenSession={onOpenInboxSession}
            onOpenIntegrations={onOpenInboxIntegrations}
          />
        </AppViewSurface>
      ) : null}
      {notesOpen ||
      (insetLayout && notesEnabled && openAppViews.includes("notes")) ? (
        <AppViewSurface active={notesOpen}>
          <NotesView
            tabbed={insetLayout}
            active={notesOpen}
            besideRail={besideRail}
            cwd={projectCwd}
            scopeProject={appViewScope}
            recents={recents}
            onClose={onLeaveNotes}
            onToggleSidebar={onToggleSidebar}
          />
        </AppViewSurface>
      ) : null}
      {automationsOpen ||
      (insetLayout && openAppViews.includes("automations")) ? (
        <AppViewSurface active={automationsOpen}>
          <AutomationsView
            tabbed={insetLayout}
            besideRail={besideRail}
            cwd={projectCwd}
            scopeProject={appViewScope}
            recents={recents}
            onClose={onLeaveAutomations}
            onToggleSidebar={onToggleSidebar}
            onLaunch={onLaunchAutomation}
            onOpenSession={onOpenAutomationSession}
          />
        </AppViewSurface>
      ) : null}
      {settingsOpen ? (
        <SettingsView
          section={settingsSection}
          anchor={settingsAnchor}
          notificationProjectPath={notificationProjectPath}
          notificationSettingsRequest={notificationSettingsRequest}
          recents={recents}
          cwd={sidebarCwd}
          sessions={sidebarHistory}
          notesSessionId={notesSessionId}
          notesCwd={projectCwd}
          liveSessions={sessions}
          onRemoveWorktree={onRemoveWorktree}
          onCheckWorktreeRemoval={onCheckWorktreeRemoval}
          onDeleteWorktreeSessions={onDeleteWorktreeSessions}
          headerHost={insetLayout ? settingsHeaderHost : undefined}
          onClose={onCloseSettings}
          onSelectSection={onSelectSettingsSection}
          onOpenSession={onOpenArchivedSession}
          onArchiveSession={onArchiveHistorySession}
          onDeleteSession={onDeleteHistorySession}
          onRestoreProject={onRestoreProject}
          onDeleteProject={onDeleteProject}
          onOpenWhatsNew={onOpenWhatsNew}
          collapsedProjectRailMode={collapsedProjectRailMode}
          onCollapsedProjectRailModeChange={onCollapsedProjectRailModeChange}
        />
      ) : null}
    </>
  );
}
