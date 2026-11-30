import { type ComponentProps } from "react";

import { FileTree } from "../../features/files/ui/FileTree";
import { ProjectSearch } from "../../features/projects/ui/ProjectSearch";
import { GitHistoryGraph } from "../../features/source-control/ui/GitHistoryGraph";
import { SourceControl } from "../../features/source-control/ui/SourceControl";
import { TasksPane } from "../../features/sessions/ui/TasksPane";
import type { OpenFileFn } from "../../features/search/model/search";
import { useLocale } from "../../shared/lib/locale";

type FileTreeProps = ComponentProps<typeof FileTree>;
type ProjectSearchProps = ComponentProps<typeof ProjectSearch>;
type SourceControlProps = ComponentProps<typeof SourceControl>;
type GitHistoryProps = ComponentProps<typeof GitHistoryGraph>;
type TasksProps = ComponentProps<typeof TasksPane>;

/** Stable fallback handlers: a fresh function each render re-invalidates children. */
const noop = () => {};

type FilesProps = {
  active: boolean;
  filesSearchOpen: boolean;
  searchFocusToken: ProjectSearchProps["focusToken"];
  gitRoot: string;
  cwd: string;
  explorer: { cwd: string; rootLabel?: string } | null;
  inset: boolean;
  remoteProject: boolean;
  gitStatuses: FileTreeProps["gitStatuses"];
  onOpenFile: FileTreeProps["onOpenFile"];
  onOpenTerminal: FileTreeProps["onOpenTerminal"];
  onFileMoved: FileTreeProps["onFileMoved"];
  onFileDeleted: FileTreeProps["onFileDeleted"];
  onOpenFilesSearch?: () => void;
  onFilesSearchOpenChange: (open: boolean) => void;
};

/** Explorer, or project search while the search field is open. */
export function SidebarFilesPane({
  active,
  filesSearchOpen,
  searchFocusToken,
  gitRoot,
  cwd,
  explorer,
  inset,
  remoteProject,
  gitStatuses,
  onOpenFile,
  onOpenTerminal,
  onFileMoved,
  onFileDeleted,
  onOpenFilesSearch,
  onFilesSearchOpenChange,
}: FilesProps) {
  const { t } = useLocale();
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        active ? "" : "hidden"
      }`}
    >
      {filesSearchOpen ? (
        <ProjectSearch
          cwd={gitRoot}
          focusToken={searchFocusToken}
          onOpenFile={onOpenFile}
          onClose={() => onFilesSearchOpenChange(false)}
        />
      ) : cwd && cwd !== "~" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {explorer ? (
            <FileTree
              key={explorer.cwd}
              cwd={explorer.cwd}
              compactHeader={inset}
              rootLabel={explorer.rootLabel}
              onOpenFile={onOpenFile}
              onOpenTerminal={remoteProject ? undefined : onOpenTerminal}
              onFileMoved={onFileMoved}
              onFileDeleted={onFileDeleted}
              onSearch={onOpenFilesSearch}
              gitStatuses={gitStatuses}
            />
          ) : null}
        </div>
      ) : (
        <p className="px-3 py-2 text-[12px] text-content/50">
          {t("shell.sidebar.no_project_folder")}
        </p>
      )}
    </div>
  );
}

type ChangesProps = {
  active: boolean;
  gitRoot: string;
  panesOpen: boolean;
  inset: boolean;
  textHarness: SourceControlProps["textHarness"];
  selectedDiffPath?: string;
  selectedDiffKind?: SourceControlProps["selectedKind"];
  selectedCommitSha?: string;
  onOpenDiff?: SourceControlProps["onOpenFile"];
  onOpenFile: OpenFileFn;
  onOpenAllChanges?: SourceControlProps["onOpenAllChanges"];
  onOpenCommit?: SourceControlProps["onOpenCommit"];
};

/** Source control review and graph, for the changes tab. */
export function SidebarChangesPane({
  active,
  gitRoot,
  panesOpen,
  inset,
  textHarness,
  selectedDiffPath,
  selectedDiffKind,
  selectedCommitSha,
  onOpenDiff,
  onOpenFile,
  onOpenAllChanges,
  onOpenCommit,
}: ChangesProps) {
  if (!active) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <SourceControl
        cwd={gitRoot}
        enabled={panesOpen}
        showGraph={!inset}
        compactHeader={inset}
        textHarness={textHarness}
        selectedPath={selectedDiffPath}
        selectedKind={selectedDiffKind}
        selectedSha={selectedCommitSha}
        onOpenFile={
          onOpenDiff ??
          ((path) => onOpenFile(path, undefined, { exact: true }))
        }
        onOpenAllChanges={onOpenAllChanges ?? noop}
        onOpenCommit={onOpenCommit ?? noop}
      />
    </div>
  );
}

type GraphProps = {
  active: boolean;
  gitRoot: string;
  panesOpen: boolean;
  selectedCommitSha?: string;
  onOpenCommit?: GitHistoryProps["onOpenCommit"];
};

/** The commit graph pane. */
export function SidebarGraphPane({
  active,
  gitRoot,
  panesOpen,
  selectedCommitSha,
  onOpenCommit,
}: GraphProps) {
  const { t } = useLocale();
  if (!active) return null;
  return (
    <div
      role="tabpanel"
      aria-label={t("shell.session.history")}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <GitHistoryGraph
        cwd={gitRoot}
        enabled={panesOpen}
        selectedSha={selectedCommitSha}
        onOpenCommit={onOpenCommit ?? noop}
      />
    </div>
  );
}

type TasksViewProps = {
  active: boolean;
  gitRoot: string;
  activeSessionId?: string;
  remoteProject: boolean;
  tasks: TasksProps["tasks"];
  history: TasksProps["history"];
  historyLoading: TasksProps["historyLoading"];
  historyLoaded: TasksProps["historyLoaded"];
  onRefreshHistory: TasksProps["onRefreshHistory"];
  unreachable: TasksProps["unreachable"];
  onClearFinished: TasksProps["onClearFinished"];
  onRemove: TasksProps["onRemove"];
};

/** Running and historical shell commands for the active session. */
export function SidebarTasksPane({
  active,
  gitRoot,
  activeSessionId,
  remoteProject,
  tasks,
  history,
  historyLoading,
  historyLoaded,
  onRefreshHistory,
  unreachable,
  onClearFinished,
  onRemove,
}: TasksViewProps) {
  const { t } = useLocale();
  if (!active) return null;
  return (
    <div
      role="tabpanel"
      aria-label={t("shell.sidebar.tasks")}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <TasksPane
        cwd={gitRoot}
        sessionId={activeSessionId ?? ""}
        tasks={tasks}
        history={history}
        historyLoading={historyLoading}
        historyLoaded={historyLoaded}
        historyEnabled={!remoteProject && Boolean(activeSessionId)}
        onRefreshHistory={onRefreshHistory}
        unreachable={unreachable}
        onClearFinished={onClearFinished}
        onRemove={onRemove}
      />
    </div>
  );
}
