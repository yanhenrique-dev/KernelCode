import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { HarnessId } from "../../sessions/model/session";
import { GitChangesPanelHeader } from "./GitChangesPanelHeader";
import { GitChangesView } from "./GitChangesView";
import {
  GitHistoryGraph,
  GraphResizeSash,
  GRAPH_PANEL_DEFAULT,
  GRAPH_PANEL_MIN,
  loadGraphPanelHeight,
  saveGraphPanelHeight,
} from "./GitHistoryGraph";
import type {
  GitFileDiffKind,
  GitHistoryCommit,
} from "./gitPanelPlatform";
import { useDiffIndex } from "./useDiffIndex";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { notifyGitChanged } from "./gitPanelPlatform";
import { WorkingTreeDiffSurface } from "./workingTreeDiffSurface";

export { GitSyncActions, usePrStatus } from "./GitSyncActions";
export { ChangeList } from "./ChangeList";
export { FileSection } from "./GitChangesView";
export { cachedIndex, rememberIndex, sameIndex } from "./useDiffIndex";

let graphOpen = true;

type Props = {
  cwd: string;
  enabled: boolean;
  showGraph?: boolean;
  compactHeader?: boolean;
  textHarness?: HarnessId;
  selectedPath?: string;
  selectedKind?: GitFileDiffKind;
  selectedSha?: string;
  onOpenFile: (path: string, kind: GitFileDiffKind, pin?: boolean) => void;
  onOpenAllChanges: (kind: GitFileDiffKind) => void;
  onOpenCommit: (commit: GitHistoryCommit, pin?: boolean) => void;
};

export function GitChangesPanel({
  cwd,
  enabled,
  showGraph = true,
  compactHeader = false,
  textHarness,
  selectedPath,
  selectedKind,
  selectedSha,
  onOpenFile,
  onOpenAllChanges,
  onOpenCommit,
}: Props) {
  const { t } = useLocale();
  const { index, reload, error: indexError } = useDiffIndex(cwd, enabled);
  useEffect(() => {
    if (!enabled) return;
    // Opening Changes signals an upcoming review. Warm its optional surface
    // while the file list loads, so the first file opens during streaming too.
    void WorkingTreeDiffSurface.preload().catch(() => {});
  }, [enabled]);
  const files = index?.files ?? [];
  const paneRef = useRef<HTMLDivElement>(null);
  // Shared across the header and the changed-files list so no two Git
  // mutations ever run against the same checkout at once.
  const [busy, setBusy] = useState<string | null>(null);
  const [graphHeight, setGraphHeight] = useState(loadGraphPanelHeight);
  const [graphExpanded, setGraphExpanded] = useState(graphOpen);
  const mutationTimers = useRef(new Set<number>());
  useEffect(
    () => () => {
      for (const id of mutationTimers.current) window.clearTimeout(id);
      mutationTimers.current.clear();
    },
    [],
  );

  useLayoutEffect(() => {
    if (!showGraph) return;
    const pane = paneRef.current;
    if (!pane || pane.clientHeight < GRAPH_PANEL_MIN + 160) return;
    const max = pane.clientHeight - 160;
    if (graphHeight > max) {
      setGraphHeight(max);
      saveGraphPanelHeight(max);
    }
  }, [graphHeight, showGraph]);

  if (!cwd || cwd === "~") {
    return (
      <p className="px-3 py-2 text-[12px] text-content/50">{t("git.panel.no_project")}</p>
    );
  }

  return (
    <div
      ref={paneRef}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
    >
      <GitChangesPanelHeader
        cwd={cwd}
        compactHeader={compactHeader}
        index={index}
        busy={busy}
        setBusy={setBusy}
        onReload={reload}
      />
      <GitChangesView
        cwd={cwd}
        textHarness={textHarness}
        index={index}
        error={indexError}
        files={files}
        selected={selectedPath}
        selectedKind={selectedKind}
        enabled={enabled}
        fill
        busy={busy}
        setBusy={setBusy}
        onOpenFile={onOpenFile}
        onOpenAllChanges={onOpenAllChanges}
        onMutated={(paths) => {
          reload();
          notifyGitChanged();
          invalidateWatchedFiles(paths);
          const timer = window.setTimeout(() => {
            mutationTimers.current.delete(timer);
            invalidateWatchedFiles(paths);
          }, 150);
          mutationTimers.current.add(timer);
        }}
      />
      {showGraph ? (
        <>
          {graphExpanded ? (
            <GraphResizeSash
              height={graphHeight}
              onHeightPaint={setGraphHeight}
              onHeightCommit={(next) => {
                setGraphHeight(next);
                saveGraphPanelHeight(next);
              }}
              maxHeight={() => {
                const pane = paneRef.current;
                if (!pane) return GRAPH_PANEL_DEFAULT * 2;
                return Math.max(GRAPH_PANEL_MIN, pane.clientHeight - 160);
              }}
            />
          ) : null}
          <div
            className={`shrink-0 overflow-hidden border-t border-stroke ${
              graphExpanded ? "min-h-0" : "h-7"
            }`}
            style={graphExpanded ? { height: graphHeight } : undefined}
          >
            <GitHistoryGraph
              cwd={cwd}
              enabled={enabled}
              expanded={graphExpanded}
              selectedSha={selectedSha}
              onToggleExpanded={() => {
                graphOpen = !graphExpanded;
                setGraphExpanded(graphOpen);
              }}
              onOpenCommit={onOpenCommit}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
