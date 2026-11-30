import { type ComponentProps, useMemo } from "react";

import type { Session } from "../../features/sessions/model/session";
import { SessionPane } from "../../features/sessions/ui/SessionPane";
import { PaneTree } from "../../features/workspace/ui/PaneTree";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { MonoViewActions } from "../shell/TitleBar";

type PaneTreeProps = ComponentProps<typeof PaneTree>;
type SessionPaneProps = ComponentProps<typeof SessionPane>;

/** Everything PaneTree shares across every tab except the tab's own state. */
export type WorkspacePaneProps = Omit<
  PaneTreeProps,
  | "layout"
  | "visible"
  | "sessions"
  | "editorPanes"
  | "dirtyFileIds"
  | "fileErrorCounts"
  | "focusedId"
  | "addToChatSessionId"
  | "composerFocused"
  | "composerFocusToken"
  | "onRatio"
>;

/** SessionPane props shared by workspace tabs and the Mono's pane. */
export type WorkspaceSessionPaneProps = Omit<
  SessionPaneProps,
  | "session"
  | "visible"
  | "focused"
  | "inSplit"
  | "addToChatTarget"
  | "composerFocused"
  | "composerFocusToken"
>;

type MonoStack = {
  viewId: string | null;
  name?: string;
  overviewOpen: boolean;
  onToggleOverview: () => void;
  onOpenSettings?: () => void;
  isSession: (id: string) => boolean;
  shownSessionActive: boolean;
  activityTurnId?: string;
  launchedSessions?: SessionPaneProps["monoLaunchedSessions"];
  shownSessionId?: string;
  onShowActivity?: SessionPaneProps["onShowMonoActivity"];
  onOpenArtifact?: SessionPaneProps["onOpenArtifact"];
  onOpenDiff: SessionPaneProps["onOpenDiff"];
  onCommitChanges?: SessionPaneProps["onCommitChanges"];
  onOpenSession?: SessionPaneProps["onOpenMonoSession"];
  inset: boolean;
};

type Props = {
  tabs: WorkspaceTab[];
  sessions: Session[];
  activeTabId: string;
  activeSessionId?: string;
  monoCovers: boolean;
  inboxViewOpen: boolean;
  monoViewId: string | null;
  projectTerminalFocused: boolean;
  composerFocused: boolean;
  composerFocusToken: number;
  dirtyFiles: Set<string>;
  fileErrorCounts: Map<string, number>;
  sessionProps: WorkspaceSessionPaneProps;
  paneProps: WorkspacePaneProps;
  onPaneRatio: (
    tabId: string,
    splitId: string,
    index: number,
    ratio: number,
  ) => void;
  mono: MonoStack;
};

/**
 * The workspace's tab stack: each open tab's pane tree and the Mono panes
 * layered over them. Linked work item panels stay outside the grid, in
 * `Workspace`.
 */
export function WorkspaceTabStack({
  tabs,
  sessions,
  activeTabId,
  activeSessionId,
  monoCovers,
  inboxViewOpen,
  monoViewId,
  projectTerminalFocused,
  composerFocused,
  composerFocusToken,
  dirtyFiles,
  fileErrorCounts,
  sessionProps,
  paneProps,
  onPaneRatio,
  mono,
}: Props) {
  // PaneTree is memoized on prop identity: keep the merged panes and each
  // tab's ratio callback stable between layout changes.
  const preparedTabs = useMemo(
    () =>
      tabs.map((tab) => {
        const terminalPanes = tab.terminalPanes ?? [];
        return {
          tab,
          editorPanes:
            terminalPanes.length > 0
              ? [...tab.editorPanes, ...terminalPanes]
              : tab.editorPanes,
          onRatio: (splitId: string, index: number, ratio: number) =>
            onPaneRatio(tab.id, splitId, index, ratio),
        };
      }),
    [tabs, onPaneRatio],
  );

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-row"
      style={{ gridArea: "main" }}
    >
      <div className="relative min-h-0 min-w-0 flex-1">
        {preparedTabs.map(({ tab, editorPanes, onRatio }) => (
          <div
            key={tab.id}
            data-workspace-tab={tab.id}
            aria-hidden={tab.id !== activeTabId || monoCovers}
            inert={tab.id !== activeTabId || monoCovers || undefined}
            className={
              tab.id === activeTabId && !monoCovers
                ? "absolute inset-0 flex h-full min-h-0 flex-col"
                : "hidden"
            }
          >
            <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
              <PaneTree
                {...paneProps}
                visible={
                  tab.id === activeTabId && !inboxViewOpen && !monoCovers
                }
                layout={tab.layout}
                sessions={sessions}
                editorPanes={editorPanes}
                dirtyFileIds={dirtyFiles}
                fileErrorCounts={fileErrorCounts}
                focusedId={
                  tab.id === activeTabId &&
                  !monoViewId &&
                  !inboxViewOpen &&
                  !tab.diffFocused &&
                  !projectTerminalFocused
                    ? tab.focusedId
                    : ""
                }
                addToChatSessionId={
                  tab.id === activeTabId ? activeSessionId : undefined
                }
                composerFocused={
                  composerFocused && !projectTerminalFocused && !monoViewId
                }
                composerFocusToken={composerFocusToken}
                onRatio={onRatio}
              />
            </div>
          </div>
        ))}
        {sessions
          .filter((session) => mono.isSession(session.id))
          .map((session) => {
            const visible = mono.viewId === session.id;
            return (
              <div
                key={session.id}
                data-mono-view={session.id}
                aria-hidden={!visible}
                inert={!visible || undefined}
                className={
                  visible
                    ? "absolute inset-0 flex h-full min-h-0 flex-col"
                    : "hidden"
                }
              >
                {mono.inset && visible && mono.name !== undefined ? (
                  <MonoViewActions
                    name={mono.name}
                    overviewOpen={mono.overviewOpen}
                    onToggleOverview={mono.onToggleOverview}
                    onOpenSettings={mono.onOpenSettings}
                    // The overview header's row, so both share a centre line.
                    className="absolute right-2.5 top-0 z-10 h-10"
                  />
                ) : null}
                <SessionPane
                  {...sessionProps}
                  session={session}
                  visible={visible}
                  focused={
                    visible &&
                    !projectTerminalFocused &&
                    !mono.shownSessionActive
                  }
                  inSplit={false}
                  addToChatTarget={visible}
                  composerFocused={
                    visible &&
                    composerFocused &&
                    !projectTerminalFocused &&
                    !mono.shownSessionActive
                  }
                  composerFocusToken={composerFocusToken}
                  onShowMonoActivity={mono.onShowActivity}
                  onOpenArtifact={mono.onOpenArtifact}
                  onOpenDiff={mono.onOpenDiff}
                  onCommitChanges={mono.onCommitChanges}
                  monoActivityTurnId={mono.activityTurnId}
                  onOpenMonoSession={mono.onOpenSession}
                  monoLaunchedSessions={
                    visible ? mono.launchedSessions : undefined
                  }
                  openMonoSessionId={mono.shownSessionId}
                  // The inset footer stays under a Mono and shows its usage.
                  monoComposerUsage={!mono.inset}
                />
              </div>
            );
          })}
      </div>
    </div>
  );
}
