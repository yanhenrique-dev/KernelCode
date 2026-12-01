import { confirmAction, showError } from "../../../shared/lib/dialogs";
import { useLocale } from "../../../shared/lib/locale";
import {
  basename,
  gitDiscardFile,
  gitStageAll,
  gitStageFile,
  gitUnstageAll,
  gitUnstageFile,
  type GitChangedFile,
} from "../../source-control/ui/gitPanelPlatform";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { notifyReviewChanged } from "../../sessions/model/checkpoint";

function fail(error: unknown) {
  void showError(error);
}

/**
 * Staging and discard actions for one project's Git index. Every mutation
 * shares the panel's busy slot and settles the index, PR and watchers once.
 */
export function useMonoProjectStaging({
  sessionId,
  root,
  busy,
  setBusy,
  settle,
}: {
  sessionId: string;
  root: string;
  busy: string | null;
  setBusy: (value: string | null) => void;
  settle: () => void;
}) {
  const { t } = useLocale();

  const runStaging = async (
    key: string,
    change: () => Promise<void>,
    paths?: string[],
  ) => {
    if (busy) return;
    setBusy(key);
    try {
      await change();
      if (paths) invalidateWatchedFiles(paths);
    } catch (error) {
      fail(error);
    } finally {
      settle();
      setBusy(null);
    }
  };

  const discard = async (file: GitChangedFile) => {
    if (busy) return;
    const name = basename(file.relative);
    const untracked = file.status === "untracked";
    const ok = await confirmAction(
      t(
        untracked ? "git.confirm.delete_untracked" : "git.confirm.discard_file",
        { name },
      ),
      {
        kind: "warning",
        okLabel: t(
          untracked ? "git.confirm.delete_short" : "git.confirm.discard_label",
        ),
      },
    );
    if (!ok) return;
    setBusy(file.relative);
    try {
      await gitDiscardFile(root, file.relative);
      invalidateWatchedFiles([file.path]);
      notifyReviewChanged(sessionId);
    } catch (error) {
      fail(error);
    } finally {
      settle();
      setBusy(null);
    }
  };

  const onAction = (
    file: GitChangedFile,
    action: "stage" | "unstage" | "discard",
  ) => {
    if (action === "discard") void discard(file);
    else
      void runStaging(file.relative, () =>
        (action === "stage" ? gitStageFile : gitUnstageFile)(
          root,
          file.relative,
        ),
      );
  };

  const onFolderAction = (folder: string, action: "stage" | "unstage") =>
    void runStaging(`${action}:${folder}`, () =>
      (action === "stage" ? gitStageFile : gitUnstageFile)(root, folder),
    );

  const stageAll = () => runStaging("stage", () => gitStageAll(root));
  const unstageAll = () => runStaging("unstage", () => gitUnstageAll(root));

  return { onAction, onFolderAction, stageAll, unstageAll };
}
