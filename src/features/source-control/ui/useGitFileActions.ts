import { useMemo } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  basename,
  gitDiscardAll,
  gitDiscardFile,
  gitStageAll,
  gitStageFile,
  gitUnstageAll,
  gitUnstageFile,
  type GitChangedFile,
} from "./gitPanelPlatform";
import { confirmNative, reportGitError } from "./gitPanelSupport";

type FileAction = "stage" | "unstage" | "discard";

export function useGitFileActions({
  cwd,
  files,
  busy,
  setBusy,
  onMutated,
}: {
  cwd: string;
  files: GitChangedFile[];
  busy: string | null;
  setBusy: (value: string | null) => void;
  onMutated: (paths?: string[]) => void;
}) {
  const { t } = useLocale();
  const unstaged = useMemo(
    () => files.filter((file) => file.unstaged),
    [files],
  );

  const run = async (file: GitChangedFile, action: FileAction) => {
    if (busy) return;
    if (action === "discard") {
      const name = basename(file.relative);
      const untracked = file.status === "untracked";
      const ok = await confirmNative(
        untracked
          ? t("git.confirm.delete_untracked", { name })
          : t("git.confirm.discard_file", { name }),
        untracked ? t("git.confirm.delete_short") : t("git.confirm.discard_label"),
      );
      if (!ok) return;
    }
    setBusy(file.relative);
    try {
      if (action === "stage") await gitStageFile(cwd, file.relative);
      else if (action === "unstage") await gitUnstageFile(cwd, file.relative);
      else await gitDiscardFile(cwd, file.relative);
      onMutated([file.path]);
    } catch (error) {
      reportGitError(error);
    } finally {
      setBusy(null);
    }
  };

  const runAll = async (action: FileAction) => {
    if (busy) return;
    if (action === "discard") {
      const n = unstaged.length;
      if (n === 0) return;
      const only = unstaged[0];
      const untrackedOnly = n === 1 && only?.status === "untracked";
      const ok = await confirmNative(
        untrackedOnly
          ? t("git.confirm.delete_untracked", {
              name: basename(only.relative),
            })
          : n === 1 && only
            ? t("git.confirm.discard_file", {
                name: basename(only.relative),
              })
            : t("git.confirm.discard_all", { n }),
        untrackedOnly ? t("git.confirm.delete_short") : t("git.confirm.discard_label"),
      );
      if (!ok) return;
    }
    setBusy(action);
    try {
      if (action === "stage") await gitStageAll(cwd);
      else if (action === "unstage") await gitUnstageAll(cwd);
      else await gitDiscardAll(cwd);
      onMutated(
        action === "discard" ? unstaged.map((file) => file.path) : undefined,
      );
    } catch (error) {
      reportGitError(error);
    } finally {
      setBusy(null);
    }
  };

  const runFolder = async (relative: string, action: "stage" | "unstage") => {
    if (busy) return;
    setBusy(`${action}:${relative}`);
    try {
      if (action === "stage") await gitStageFile(cwd, relative);
      else await gitUnstageFile(cwd, relative);
      onMutated(
        files
          .filter((file) => file.relative.startsWith(`${relative}/`))
          .map((file) => file.path),
      );
    } catch (error) {
      reportGitError(error);
    } finally {
      setBusy(null);
    }
  };

  return { run, runAll, runFolder };
}
