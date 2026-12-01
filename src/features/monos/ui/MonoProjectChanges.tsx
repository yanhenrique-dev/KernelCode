import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Minus, Plus } from "../../../shared/ui/icons";
import type {
  GitChangedFile,
  GitDiffIndex,
} from "../../source-control/ui/gitPanelPlatform";
import {
  ChangeList,
  FileSection,
} from "../../source-control/ui/GitChangesPanel";
import {
  loadChangesView,
  saveChangesView,
  type ChangesView,
} from "../../settings/model/appearance";

/**
 * The staged and unstaged lists, their empty/loading state and the view mode
 * shared by both sections.
 */
export function MonoProjectChanges({
  index,
  staged,
  unstaged,
  status,
  busy,
  onOpenFile,
  onAction,
  onFolderAction,
  onStageAll,
  onUnstageAll,
}: {
  index: GitDiffIndex | null;
  staged: GitChangedFile[];
  unstaged: GitChangedFile[];
  status: string | null;
  busy: string | null;
  onOpenFile: (path: string) => void;
  onAction: (
    file: GitChangedFile,
    action: "stage" | "unstage" | "discard",
  ) => void;
  onFolderAction: (folder: string, action: "stage" | "unstage") => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
}) {
  const { t } = useLocale();
  const [view, setView] = useState<ChangesView>(loadChangesView);
  const [commitOpen, setCommitOpen] = useState(true);
  const [restOpen, setRestOpen] = useState(true);

  const toggleView = () => {
    const next = view === "tree" ? "list" : "tree";
    saveChangesView(next);
    setView(next);
  };

  const changeListProps = {
    view,
    busy,
    onOpenFile,
    onAction,
    onFolderAction,
  };
  const changed = index?.files ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-none py-1">
      {changed.length === 0 ? (
        <p role="status" className="px-3 py-2 text-[12px] text-content/45">
          {status ??
            (index ? t("git.panel.empty_clean") : t("git.panel.loading"))}
        </p>
      ) : (
        <>
          {status ? (
            <p role="status" className="px-3 pb-1 text-[11px] text-content/55">
              {status}
            </p>
          ) : null}
          {staged.length > 0 ? (
            <FileSection
              title={t("git.section.staged")}
              count={staged.length}
              open={commitOpen}
              onToggle={() => setCommitOpen((open) => !open)}
              view={view}
              onToggleView={toggleView}
              headerActions={[
                {
                  title: t("git.action.unstage_all"),
                  icon: (
                    <Minus
                      aria-hidden
                      className="size-3.5"
                      strokeWidth={1.75}
                    />
                  ),
                  onClick: onUnstageAll,
                },
              ]}
            >
              <ChangeList {...changeListProps} files={staged} kind="staged" />
            </FileSection>
          ) : null}
          {unstaged.length > 0 ? (
            <FileSection
              title={t("git.section.unstaged")}
              count={unstaged.length}
              open={restOpen}
              onToggle={() => setRestOpen((open) => !open)}
              view={view}
              onToggleView={toggleView}
              headerActions={[
                {
                  title: t("git.action.stage_all"),
                  icon: (
                    <Plus aria-hidden className="size-3.5" strokeWidth={1.75} />
                  ),
                  onClick: onStageAll,
                },
              ]}
            >
              <ChangeList
                {...changeListProps}
                files={unstaged}
                kind="unstaged"
              />
            </FileSection>
          ) : null}
        </>
      )}
    </div>
  );
}
