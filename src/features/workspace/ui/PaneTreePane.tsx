import type { CSSProperties, PointerEvent, RefObject } from "react";
import { FilePane } from "../../files/ui/FilePane";
import { sameProjectPath } from "../../projects/model/recents";
import { SessionPane } from "../../sessions/ui/SessionPane";
import { sessionWorkCwd, type Session } from "../../sessions/model/session";
import type { EditorPane, LayoutLeaf, PaneEdge } from "../model/layout";
import type { PaneDrop } from "../model/paneDrop";
import type { PaneTreeProps } from "./paneTreeTypes";
import type { LeavingPane, PaneEnterFrom } from "./paneSlideModel";

type PaneTreePaneProps = {
  tree: PaneTreeProps;
  leaf: LayoutLeaf;
  leaving?: LeavingPane;
  editorPane?: EditorPane;
  session?: Session;
  busySessions: readonly Session[];
  inSplit: boolean;
  dragging: boolean;
  drop: PaneDrop | null;
  enteringPanes: RefObject<Map<string, PaneEnterFrom>>;
  onPaneDragStart?: (event: PointerEvent<HTMLElement>) => void;
};

/** One layout pane: its box, drop hint, and the file or session surface. */
export function PaneTreePane({
  tree,
  leaf,
  leaving,
  editorPane,
  session,
  busySessions,
  inSplit,
  dragging,
  drop,
  enteringPanes,
  onPaneDragStart,
}: PaneTreePaneProps) {
  const {
    visible,
    sessions,
    dirtyFileIds,
    fileErrorCounts,
    focusedId,
    addToChatSessionId,
    composerFocused,
    composerFocusToken,
    recents,
    hideProjectPicker,
    workspaceSwitchingSessionId,
    editorNavigation,
    transcriptPool,
    onFocus,
    onClose,
    onSelectFile,
    onCloseFile,
    onCloseOtherFiles,
    onPinFile,
    onReorderFiles,
    onFileDirtyChange,
    onFileErrorCountChange,
    onCwdChange,
    onBranchChange,
    onWorktreeChange,
    onWorkspaceModeChange,
    onWorktreeBaseChange,
    onManageWorktrees,
    onModelChange,
    onModelSettingsChange,
    onRuntimeModeChange,
    onSaveDraft,
    onRemoveDraft,
    onSubmit,
    onStop,
    onCompactContext,
    onPlaceSessionInFolder,
    onDeleteQueuedMessage,
    onEditQueuedMessage,
    onQueuedMessageEditingChange,
    onSteerQueuedMessage,
    onResumeQueue,
    onUsageLimitResume,
    onUsageLimitResumeAtReset,
    onUsageLimitDismiss,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
    onOpenLinkedWorkItem,
    onArchiveSession,
    onDeleteSession,
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenFile,
    onOpenDiff,
    onOpenPlan,
    onUpdatePlan,
    onBuildPlan,
    onSecondOpinion,
    onHandoff,
    onBtwSubmit,
    onBtwRetry,
    onBtwDelete,
    onBtwStop,
    onBtwModelChange,
    onNewTerminal,
    onTerminalMetaChange,
  } = tree;
  const backgroundStyle = {
    "--chat-background-left": `${(-leaf.rect.x / leaf.rect.w) * 100}%`,
    "--chat-background-top": `${(-leaf.rect.y / leaf.rect.h) * 100}%`,
    "--chat-background-width": `${100 / leaf.rect.w}%`,
    "--chat-background-height": `${100 / leaf.rect.h}%`,
  } as CSSProperties;

  return (
    <div
      data-pane-id={leaf.id}
      data-pane-leaving={leaving ? "" : undefined}
      aria-hidden={leaving ? true : undefined}
      inert={leaving ? true : undefined}
      className={`absolute flex min-h-0 min-w-0 flex-col overflow-hidden ${dragging ? "opacity-40" : ""}${leaving ? " pointer-events-none" : ""}`}
      // The new pane focuses its composer or editor while it is still
      // offscreen, and focus scrolls this clip box to reveal it, which
      // fights the slide. Scroll events land before paint, so undoing
      // it here never shows.
      onScroll={(event) => {
        if (!enteringPanes.current.has(leaf.id)) return;
        event.currentTarget.scrollLeft = 0;
        event.currentTarget.scrollTop = 0;
      }}
      style={{
        left: `${leaf.rect.x * 100}%`,
        top: `${leaf.rect.y * 100}%`,
        width: `${leaf.rect.w * 100}%`,
        height: `${leaf.rect.h * 100}%`,
        ...backgroundStyle,
      }}
    >
      {drop && drop.overId === leaf.id && drop.fromId !== leaf.id ? (
        <PaneDropHint edge={drop.edge} />
      ) : null}
      <div
        data-pane-content=""
        data-pane-enter={
          leaving ? undefined : enteringPanes.current.get(leaf.id)
        }
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        {editorPane ? (
          <FilePane
            pane={editorPane}
            deferBody={!leaving && enteringPanes.current.has(leaf.id)}
            visible={visible}
            focused={!leaving && focusedId === editorPane.id}
            showTabs={inSplit || editorPane.files.length > 1}
            dirtyFileIds={dirtyFileIds}
            fileErrorCounts={fileErrorCounts}
            sessions={sessions}
            onFocus={onFocus}
            onSelectFile={onSelectFile}
            onCloseFile={onCloseFile}
            onCloseOtherFiles={onCloseOtherFiles}
            onPinFile={onPinFile}
            onReorderFiles={onReorderFiles}
            onDirtyChange={onFileDirtyChange}
            onErrorCountChange={onFileErrorCountChange}
            onOpenFile={onOpenFile}
            onUpdatePlan={onUpdatePlan}
            onBuildPlan={onBuildPlan}
            editorNavigation={editorNavigation}
            onPaneDragStart={onPaneDragStart}
            onTerminalMetaChange={onTerminalMetaChange}
          />
        ) : session ? (
          <SessionPane
            session={session}
            workspaceSwitchingSessionId={workspaceSwitchingSessionId}
            reviewUndoLocked={busySessions.some(
              (other) =>
                other.id !== session.id &&
                sameProjectPath(sessionWorkCwd(other), sessionWorkCwd(session)),
            )}
            visible={visible}
            focused={focusedId === session.id}
            addToChatTarget={addToChatSessionId === session.id}
            inSplit={inSplit}
            composerFocused={composerFocused}
            composerFocusToken={composerFocusToken}
            recents={recents}
            hideProjectPicker={hideProjectPicker}
            onFocus={onFocus}
            onClose={onClose}
            onCwdChange={onCwdChange}
            onBranchChange={onBranchChange}
            onWorktreeChange={onWorktreeChange}
            onWorkspaceModeChange={onWorkspaceModeChange}
            onWorktreeBaseChange={onWorktreeBaseChange}
            onManageWorktrees={onManageWorktrees}
            onModelChange={onModelChange}
            onModelSettingsChange={onModelSettingsChange}
            onRuntimeModeChange={onRuntimeModeChange}
            onSaveDraft={onSaveDraft}
            onRemoveDraft={onRemoveDraft}
            onSubmit={onSubmit}
            onStop={onStop}
            onCompactContext={onCompactContext}
            onPlaceSessionInFolder={onPlaceSessionInFolder}
            onDeleteQueuedMessage={onDeleteQueuedMessage}
            onEditQueuedMessage={onEditQueuedMessage}
            onQueuedMessageEditingChange={onQueuedMessageEditingChange}
            onSteerQueuedMessage={onSteerQueuedMessage}
            onResumeQueue={onResumeQueue}
            onUsageLimitResume={onUsageLimitResume}
            onUsageLimitResumeAtReset={onUsageLimitResumeAtReset}
            onUsageLimitDismiss={onUsageLimitDismiss}
            onInboxCardDismiss={onInboxCardDismiss}
            onLinkedWorkItemUpdateCardDismiss={
              onLinkedWorkItemUpdateCardDismiss
            }
            onNoteCardDismiss={onNoteCardDismiss}
            onOpenLinkedWorkItem={onOpenLinkedWorkItem}
            onArchiveSession={onArchiveSession}
            onDeleteSession={onDeleteSession}
            onApproval={onApproval}
            onQuestionReply={onQuestionReply}
            onQuestionInteraction={onQuestionInteraction}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
            onOpenPlan={onOpenPlan}
            onBuildPlan={onBuildPlan}
            onSecondOpinion={onSecondOpinion}
            onHandoff={onHandoff}
            onBtwSubmit={onBtwSubmit}
            onBtwRetry={onBtwRetry}
            onBtwDelete={onBtwDelete}
            onBtwStop={onBtwStop}
            onBtwModelChange={onBtwModelChange}
            onNewTerminal={onNewTerminal}
            onPaneDragStart={onPaneDragStart}
            transcriptPool={transcriptPool}
          />
        ) : null}
      </div>
    </div>
  );
}

function PaneDropHint({ edge }: { edge: PaneEdge }) {
  const wash =
    edge === "left"
      ? "absolute inset-y-0 left-0 w-1/2 bg-accent/15"
      : edge === "right"
        ? "absolute inset-y-0 right-0 w-1/2 bg-accent/15"
        : edge === "top"
          ? "absolute inset-x-0 top-0 h-1/2 bg-accent/15"
          : "absolute inset-x-0 bottom-0 h-1/2 bg-accent/15";
  const line =
    edge === "left"
      ? "absolute inset-y-0 left-0 w-0.5 bg-accent"
      : edge === "right"
        ? "absolute inset-y-0 right-0 w-0.5 bg-accent"
        : edge === "top"
          ? "absolute inset-x-0 top-0 h-0.5 bg-accent"
          : "absolute inset-x-0 bottom-0 h-0.5 bg-accent";
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <div className={wash} />
      <div className={line} />
    </div>
  );
}
