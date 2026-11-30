import { useCallback, useEffect, useState } from "react";
import { useLocale, t as translate, type Translate } from "../../../shared/lib/locale";
import {
  CloudUpload,
  ExternalLink,
  GitPullRequest,
  Loader,
  RefreshCw,
} from "../../../shared/ui/icons";
import type { GitDiffIndex, GitPr } from "../../../platform/tauri/fs";
import { gitPrStatus } from "../data/gitSyncBridge";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

const prByCwd = new Map<string, GitPr | null>();
/** A checkout can switch branches without unmounting: PRs are per ref, not per folder. */
const prCacheKey = (cwd: string, branch: string) => `${cwd}\0${branch}`;

export function usePrStatus(
  cwd: string,
  branch: string | null | undefined,
): { pr: GitPr | null; reload: () => void } {
  const [pr, setPr] = useState<GitPr | null>(() => cachedPr(cwd, branch));
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!cwd || cwd === "~" || !branch) {
      setPr(null);
      return;
    }
    // A branch switch keeps the previous PR on screen until the fetch lands;
    // seed the new ref from cache (or clear it) before loading.
    setPr(cachedPr(cwd, branch));
    let cancelled = false;
    const load = () => {
      void gitPrStatus(cwd)
        .then((next) => {
          if (cancelled) return;
          prByCwd.set(prCacheKey(cwd, branch), next);
          setPr(next);
        })
        .catch(() => {
          if (cancelled) return;
          prByCwd.set(prCacheKey(cwd, branch), null);
          setPr(null);
        });
    };
    load();
    const onResume = () => load();
    window.addEventListener("focus", onResume);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onResume);
    };
  }, [branch, cwd, nonce]);

  return { pr, reload };
}

function cachedPr(
  cwd: string,
  branch: string | null | undefined,
): GitPr | null {
  if (!cwd || cwd === "~" || !branch) return null;
  return prByCwd.get(prCacheKey(cwd, branch)) ?? null;
}

export function syncStatusLabel(
  index: GitDiffIndex,
  tr: Translate = enTranslate,
): string {
  if (index.ahead > 0 && index.behind > 0) {
    return tr("git.status.diverged", { upstream: index.upstream ?? "upstream" });
  }
  if (index.ahead > 0) {
    const n = index.ahead;
    return tr(n === 1 ? "git.status.unpushed_one" : "git.status.unpushed_other", {
      n,
    });
  }
  if (index.behind > 0) {
    const n = index.behind;
    return tr(
      n === 1 ? "git.status.incoming_one" : "git.status.incoming_other",
      { n },
    );
  }
  return tr("git.status.no_files");
}

export function GitSyncActions({
  index,
  pr,
  busy,
  hasRemote,
  hasOpenPr,
  onDefault,
  canSync,
  canPublish,
  canCreatePr,
  canViewPr,
  onSync,
  onCreatePr,
  onViewPr,
}: {
  index: GitDiffIndex;
  pr: GitPr | null;
  busy: string | null;
  hasRemote: boolean;
  hasOpenPr: boolean;
  onDefault: boolean;
  canSync: boolean;
  canPublish: boolean;
  canCreatePr: boolean;
  canViewPr: boolean;
  onSync: () => void;
  onCreatePr: () => void;
  onViewPr: () => void;
}) {
  const { t } = useLocale();
  if (!hasRemote) return null;
  const ahead = index.ahead;
  const behind = index.behind;
  const dest =
    index.upstream ?? `${index.remote ?? "origin"}/${index.branch ?? "HEAD"}`;
  const syncing = busy === "sync";
  const syncTitle = syncing
    ? t("git.sync.syncing")
    : canPublish
      ? index.branch
        ? t("git.sync.publish_named", { branch: index.branch })
        : t("git.sync.publish")
      : behind > 0 && ahead > 0
        ? t("git.sync.pull_push", { behind, ahead, dest })
        : behind > 0
          ? t(behind === 1 ? "git.sync.pull_one" : "git.sync.pull_other", {
              n: behind,
              dest,
            })
          : t(ahead === 1 ? "git.sync.push_one" : "git.sync.push_other", {
              n: ahead,
              dest,
            });
  const createTitle = index.defaultBranch
    ? t("git.pr.create_named", { branch: index.defaultBranch })
    : t("git.pr.create_full");
  const viewTitle = pr?.title
    ? t("git.pr.view_named", { number: pr.number, title: pr.title })
    : t("git.pr.view");
  const btn =
    "flex h-7 w-full min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] font-medium disabled:opacity-40";
  const secondary = `${btn} bg-content/10 text-content hover:bg-content/15`;
  const showCreatePr = !hasOpenPr && !onDefault;
  const showViewPr = hasOpenPr;
  if (!canPublish && !canSync && !showCreatePr && !showViewPr) return null;

  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      {canPublish ? (
        <button
          type="button"
          title={syncTitle}
          disabled={!!busy}
          onClick={onSync}
          className={secondary}
        >
          {syncing ? (
            <Loader
              className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              strokeWidth={1.75}
            />
          ) : (
            <CloudUpload className="size-3.5 shrink-0" strokeWidth={1.75} />
          )}
          <span className="min-w-0 truncate">{t("git.sync.publish")}</span>
        </button>
      ) : canSync ? (
        <button
          type="button"
          title={syncTitle}
          disabled={!!busy}
          onClick={onSync}
          className={secondary}
        >
          <RefreshCw
            className={`size-3.5 shrink-0 ${syncing ? "animate-spin motion-reduce:animate-none" : ""}`}
            strokeWidth={1.75}
          />
          <span className="min-w-0 truncate">{t("git.sync.sync")}</span>
          {behind > 0 ? (
            <span className="shrink-0 tabular-nums text-content/55">
              ↓{behind}
            </span>
          ) : null}
          {ahead > 0 ? (
            <span className="shrink-0 tabular-nums text-content/55">
              ↑{ahead}
            </span>
          ) : null}
        </button>
      ) : null}
      {showCreatePr ? (
        <button
          type="button"
          title={createTitle}
          disabled={!canCreatePr || !!busy}
          onClick={onCreatePr}
          className={secondary}
        >
          {busy === "pr" ? (
            <Loader
              className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              strokeWidth={1.75}
            />
          ) : (
            <GitPullRequest className="size-3.5 shrink-0" strokeWidth={1.75} />
          )}
          {t("git.pr.create")}
        </button>
      ) : null}
      {showViewPr ? (
        <button
          type="button"
          title={viewTitle}
          disabled={!canViewPr || !!busy}
          onClick={onViewPr}
          className={secondary}
        >
          <ExternalLink className="size-3.5 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0 truncate">
            {pr?.number
              ? t("git.pr.view_short_named", { number: pr.number })
              : t("git.pr.view_short")}
          </span>
        </button>
      ) : null}
    </div>
  );
}
