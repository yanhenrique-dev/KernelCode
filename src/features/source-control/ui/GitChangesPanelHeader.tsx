import { useEffect, useRef, useState } from "react";
import {
  GitBranch,
  Loader,
  MoreHorizontal,
  RefreshCw,
} from "../../../shared/ui/icons";
import { PaneHeader } from "../../../shared/ui/PaneHeader";
import { Popover } from "../../../shared/ui/Popover";
import { useLocale } from "../../../shared/lib/locale";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { gitPull, notifyGitChanged, type GitDiffIndex } from "./gitPanelPlatform";
import { reportGitError } from "./gitPanelSupport";

export function GitChangesPanelHeader({
  cwd,
  compactHeader,
  index,
  busy,
  setBusy,
  onReload,
}: {
  cwd: string;
  compactHeader: boolean;
  index: GitDiffIndex | null;
  busy: string | null;
  setBusy: (value: string | null) => void;
  onReload: () => void;
}) {
  const { t } = useLocale();
  const branchMenuRef = useRef<HTMLButtonElement>(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const canPull = Boolean(index?.remote) && Boolean(index?.upstream);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const pull = async () => {
    if (!canPull) return;
    setStatus(null);
    setBusy("pull");
    try {
      await gitPull(cwd);
      onReload();
      notifyGitChanged();
      invalidateWatchedFiles();
      setStatus(t("git.sync.pull_complete"));
    } catch (error) {
      reportGitError(error);
    } finally {
      setBusy(null);
      setBranchMenuOpen(false);
    }
  };

  return (
    <PaneHeader compact={compactHeader} role="toolbar" aria-label={t("git.panel.title")}>
      <span className="shrink-0">{t('git.panel.title')}</span>
      {/* Keep the live region mounted so its text change is announced. */}
      <span className="sr-only" role="status" aria-live="polite">
        {status ?? ""}
      </span>
      {status ? (
        <span
          aria-hidden
          className="min-w-0 truncate text-[11px] text-content/50"
        >
          {status}
        </span>
      ) : null}
      {index?.branch ? (
        <div className="relative ml-auto flex min-w-0 items-center gap-2">
          <span className="flex min-w-0 items-center gap-1 text-[11px] text-content/50">
            <GitBranch className="size-3 shrink-0" strokeWidth={1.75} />
            <span className="min-w-0 truncate">{index.branch}</span>
            {index.ahead > 0 ? (
              <span className="shrink-0 tabular-nums text-content/40">
                ↑{index.ahead}
              </span>
            ) : null}
            {index.behind > 0 ? (
              <span className="shrink-0 tabular-nums text-content/40">
                ↓{index.behind}
              </span>
            ) : null}
          </span>
          <button
            ref={branchMenuRef}
            type="button"
            aria-haspopup="menu"
            aria-label={t("git.branch.actions")}
            aria-expanded={branchMenuOpen}
            disabled={busy !== null}
            onClick={() => setBranchMenuOpen((open) => !open)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/5 hover:text-content disabled:opacity-40 aria-expanded:bg-content/10 aria-expanded:text-content"
          >
            {busy === "pull" ? (
              <Loader className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
            ) : (
              <MoreHorizontal className="size-4" strokeWidth={2} />
            )}
          </button>
          <Popover
            open={branchMenuOpen}
            anchor={branchMenuRef}
            align="end"
            onDismiss={() => setBranchMenuOpen(false)}
            role="menu"
            aria-label={t("git.branch.actions")}
            className="min-w-36 p-1"
          >
            <button
              type="button"
              role="menuitem"
              disabled={busy !== null || !canPull}
              title={
                canPull
                  ? undefined
                  : t("git.sync.needs_upstream")
              }
              onClick={() => void pull()}
              className="flex h-7 w-full items-center gap-2 rounded-lg px-2 text-left text-[12px] text-content hover:bg-content/10 disabled:opacity-40"
            >
              {busy === "pull" ? (
                <Loader
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  strokeWidth={1.75}
                />
              ) : (
                <RefreshCw className="size-3.5" strokeWidth={1.75} />
              )}
              {busy === "pull" ? t("git.sync.pulling") : t("git.sync.pull")}
            </button>
          </Popover>
        </div>
      ) : (
        <span className="ml-auto" />
      )}
    </PaneHeader>
  );
}
