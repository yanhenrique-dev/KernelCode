import { ChevronDown, ChevronRight, FileDiff } from "../../../shared/ui/icons";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ensureSessionCheckpoint,
  forgetSessionCheckpoint,
  keepSessionChanges,
  notifyReviewChanged,
  undoSessionChanges,
  type CheckpointFile,
} from "../model/checkpoint";
import {
  EMPTY_SESSION_REVIEW,
  sessionReviewCache,
} from "../data/sessionReviewCache";
import { invalidateProjectFiles } from "../../files/model/fileIndex";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { basename, notifyGitChanged } from "../../../platform/tauri/fs";
import { formatInteger } from "../../../shared/lib/numbers";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";

type Props = {
  sessionId: string;
  cwd: string;
  enabled?: boolean;
  busy?: boolean;
  undoLocked?: boolean;
  editedPaths?: readonly string[];
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
  onCommit?: (session: { sessionId: string; cwd: string }) => void;
};

import { useLocale } from "../../../shared/lib/locale";

export function SessionReview({
  sessionId,
  cwd,
  enabled = true,
  busy = false,
  undoLocked = false,
  editedPaths,
  onOpenDiff,
  onCommit,
}: Props) {
  const { t } = useLocale();
  const { files, setFiles, error, stale, interrupted, load, filesRef } =
    useSessionReviewFiles(
    sessionId,
    cwd,
    enabled,
    busy,
    editedPaths,
  );
  // The card opens showing the files it changed, not only the totals.
  const [expanded, setExpanded] = useState(true);
  const [acting, setActing] = useState<"keep" | "undo" | null>(null);
  const [resetState, setResetState] = useState<"idle" | "running" | "failed">(
    "idle",
  );

  /**
   * The snapshots are gone, so the only recovery is a new baseline: drop this
   * session's checkpoint state and let the next turn record from scratch.
   */
  const resetCheckpoint = () => {
    if (resetState === "running") return;
    setResetState("running");
    void forgetSessionCheckpoint(sessionId)
      .then(() => ensureSessionCheckpoint(sessionId, cwd))
      .then(() => {
        notifyReviewChanged(sessionId);
        setResetState("idle");
      })
      .catch(() => setResetState("failed"));
  };

  useEffect(() => {
    if (files.length <= 3) setExpanded(false);
  }, [files.length]);

  // The card represents the result of a turn. Keep it out of the live turn,
  // then refresh and reveal it once the turn has settled.
  if (busy) return null;
  if (error) {
    return (
      <div className="px-4 pt-1 pb-2 font-sans" data-session-review-shell>
        <div
          role="status"
          className="rounded-xl border border-content/6 bg-content/3 px-3 py-2.5"
        >
          <p className="text-[12px] font-medium text-content/80">
            {t("session.review.record_error")}
          </p>
          <p className="mt-1 text-[11px] text-content/50">{error}</p>
        </div>
      </div>
    );
  }
  if (interrupted) {
    return (
      <div className="px-4 pt-1 pb-2 font-sans" data-session-review-shell>
        <div
          role="status"
          className="rounded-xl border border-content/6 bg-content/3 px-3 py-2.5"
        >
          <p className="text-[12px] leading-[1.5] text-content/60">
            {t("session.review.interrupted")}
          </p>
        </div>
      </div>
    );
  }
  if (stale) {
    // The stored snapshots are gone, so there is no diff to show and no undo
    // to offer. Say it once, with the only action that can help.
    return (
      <div className="px-4 pt-1 pb-2 font-sans" data-session-review-shell>
        <div
          role="status"
          className="rounded-xl border border-content/6 bg-content/3 px-3 py-2.5"
        >
          <p className="text-[12px] font-medium text-content/80">
            {t("session.review.stale_title")}
          </p>
          <p className="mt-1 text-[11px] leading-[1.5] text-content/50">
            {t("session.review.stale_body")}
          </p>
          <button
            type="button"
            disabled={resetState === "running"}
            className="mt-2 rounded-md bg-content/10 px-2.5 py-1 text-[11px] text-content/80 hover:bg-content/15 disabled:opacity-50"
            onClick={resetCheckpoint}
          >
            {t("session.review.stale_action")}
          </button>
          {resetState === "failed" ? (
            <p className="mt-1 text-[11px] text-red-400/80">
              {t("session.review.stale_failed")}
            </p>
          ) : null}
        </div>
      </div>
    );
  }
  if (files.length === 0) return null;

  const disabled = acting != null;
  const canUndoAll = !undoLocked && files.every((file) => file.undoable);
  const visibleFiles = expanded ? files : files.slice(0, 3);
  const hiddenFileCount = files.length - visibleFiles.length;
  const totals = sumChanges(files);

  const run = (action: "keep" | "undo") => {
    if (disabled) return;
    setActing(action);
    const op =
      action === "keep"
        ? keepSessionChanges(sessionId, cwd)
        : undoSessionChanges(sessionId, cwd);
    const previous = filesRef.current.map((file) => file.path);
    void op
      .then((status) => {
        notifyGitChanged();
        setFiles(status.files);
        invalidateWatchedFiles(previous);
        invalidateProjectFiles(cwd);
      })
      .catch(() => load())
      .finally(() => setActing(null));
  };

  return (
    <div className="px-4 pt-1 pb-2 font-sans" data-session-review-shell>
      <div
        className="overflow-hidden rounded-xl border border-content/6 bg-content/3"
        data-session-review
      >
        <div className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-content/8 text-content/55">
            <FileDiff aria-hidden className="size-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-medium text-content/80">
              <span title={t("session.review.recorded_title")}>
                {files.length === 1
                  ? t("session.review.changed_one", { count: files.length })
                  : t("session.review.changed_other", { count: files.length })}
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-sans text-[11px] font-semibold tabular-nums -mt-0.5">
              <span className="text-diff-add-fg">
                +{formatInteger(totals.additions)}
              </span>
              <span className="text-diff-del-fg">
                -{formatInteger(totals.deletions)}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title={
                canUndoAll
                  ? t("session.review.undo_recorded")
                  : undoLocked
                    ? t("session.review.undo_locked_running")
                    : t("session.review.undo_locked_stale")
              }
              disabled={disabled || !canUndoAll}
              onClick={() => run("undo")}
              className="h-7 rounded-md px-2.5 text-[11px] text-content/50 hover:bg-content/8 hover:text-content disabled:opacity-35"
            >
              {t("session.review.undo")}
            </button>
            <button
              type="button"
              title={t("session.review.keep_recorded")}
              disabled={disabled}
              onClick={() => run("keep")}
              className="h-7 rounded-md px-2.5 text-[11px] text-content/50 hover:bg-content/8 hover:text-content disabled:opacity-35"
            >
              {t("session.review.keep")}
            </button>
            {onCommit ? (
              <button
                type="button"
                title={t("session.review.commit_recorded")}
                onClick={() => onCommit({ sessionId, cwd })}
                className="h-7 rounded-md px-2.5 text-[11px] text-content/50 hover:bg-content/8 hover:text-content"
              >
                {t("session.review.commit")}
              </button>
            ) : null}
            <button
              type="button"
              title={t("session.review.review")}
              onClick={() => onOpenDiff(undefined, { sessionId, cwd })}
              className="h-7 rounded-md bg-content/8 px-2.5 text-[11px] font-medium text-content/75 hover:bg-content/12 hover:text-content"
            >
              {t("session.review.review_short")}
            </button>
          </div>
        </div>
        <ul
          className={`scrollbar-none border-t border-content/5 py-1 ${
            expanded ? "max-h-64 overflow-y-auto" : ""
          }`}
        >
          {visibleFiles.map((file) => (
            <li key={file.relative}>
              <FileRow
                file={file}
                sessionId={sessionId}
                cwd={cwd}
                onOpenDiff={onOpenDiff}
              />
            </li>
          ))}
        </ul>
        {files.length > 3 ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className="flex h-8 w-full items-center gap-1.5 border-t border-content/5 px-3 text-left text-[11px] text-content/45 hover:bg-content/5 hover:text-content/70"
          >
            {expanded ? (
              <ChevronDown aria-hidden className="size-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronRight aria-hidden className="size-3.5" strokeWidth={1.75} />
            )}
            <span>
              {expanded
                ? t("session.review.show_fewer")
                : hiddenFileCount === 1
                  ? t("session.review.show_more_one", { count: hiddenFileCount })
                  : t("session.review.show_more_other", { count: hiddenFileCount })}
            </span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Cached changes shared by the transcript card and compact review button. */
function useSessionReviewFiles(
  sessionId: string,
  cwd: string,
  enabled: boolean,
  busy: boolean,
  editedPaths?: readonly string[],
) {
  const editScope =
    editedPaths === undefined ? undefined : JSON.stringify(editedPaths);
  const valid = !!sessionId && !!cwd && cwd !== "~";
  const subscribe = useCallback(
    (listener: () => void) =>
      valid && enabled && !busy
        ? sessionReviewCache.subscribe(sessionId, cwd, editScope, listener)
        : () => {},
    [valid, enabled, busy, sessionId, cwd, editScope],
  );
  const getSnapshot = useCallback(
    () =>
      valid && !busy
        ? sessionReviewCache.getSnapshot(sessionId, cwd)
        : EMPTY_SESSION_REVIEW,
    [valid, busy, sessionId, cwd],
  );
  const { files, error, stale, interrupted } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => {
    if (valid && busy) sessionReviewCache.startTurn(sessionId, cwd);
  }, [valid, busy, sessionId, cwd]);
  const load = useCallback(() => {
    if (valid) void sessionReviewCache.refresh(sessionId, cwd);
  }, [valid, sessionId, cwd]);
  const setFiles = useCallback(
    (next: CheckpointFile[]) =>
      sessionReviewCache.setFiles(sessionId, cwd, next),
    [sessionId, cwd],
  );

  return { files, setFiles, error, stale, interrupted, load, filesRef };
}

export type SessionChangeTotals = {
  files: number;
  additions: number;
  deletions: number;
};

/**
 * A session's recorded changes as one summary. A running turn keeps the
 * last settled summary, so the count does not drop out and back each turn.
 */
export function useSessionChangeTotals(
  sessionId: string,
  cwd: string,
  {
    enabled = true,
    busy = false,
    editedPaths,
  }: Pick<Props, "enabled" | "busy" | "editedPaths"> = {},
): SessionChangeTotals | null {
  const { files } = useSessionReviewFiles(
    sessionId,
    cwd,
    enabled,
    busy,
    editedPaths,
  );
  const settled = useRef<{
    key: string;
    totals: SessionChangeTotals | null;
  } | null>(null);
  const key = JSON.stringify([sessionId, cwd]);
  if (settled.current?.key !== key) settled.current = { key, totals: null };
  if (!busy) {
    const previous = settled.current.totals;
    const totals = sumChanges(files);
    settled.current.totals =
      files.length === 0
        ? null
        : previous?.files === files.length &&
            previous.additions === totals.additions &&
            previous.deletions === totals.deletions
          ? previous
          : { files: files.length, ...totals };
  }
  return settled.current.totals;
}

function sumChanges(files: CheckpointFile[]) {
  return files.reduce(
    (sum, file) => ({
      additions: sum.additions + file.additions,
      deletions: sum.deletions + file.deletions,
    }),
    { additions: 0, deletions: 0 },
  );
}

function FileRow({
  file,
  sessionId,
  cwd,
  onOpenDiff,
}: {
  file: CheckpointFile;
  sessionId: string;
  cwd: string;
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
}) {
  const name = basename(file.relative);
  return (
    <button
      type="button"
      title={file.relative}
      onClick={() => onOpenDiff(file.path, { sessionId, cwd })}
      className="flex h-8 w-full min-w-0 items-center gap-2 px-3 text-left text-content/65 hover:bg-content/5 hover:text-content"
    >
      <FileTypeIcon name={name} isDir={false} size={15} />
      <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
        {file.relative}
      </span>
      <DiffCounts file={file} />
    </button>
  );
}

function DiffCounts({ file }: { file: CheckpointFile }) {
  const { t } = useLocale();
  if (!file.exact) {
    return (
      <span
        title={t("session.review.diff_unavailable")}
        className="shrink-0 text-[11px] font-medium text-content/45"
      >
        {t("session.review.diff_short")}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 gap-2 font-sans text-[11px] font-semibold tabular-nums">
      <span className="text-diff-add-fg">+{formatInteger(file.additions)}</span>
      <span className="text-diff-del-fg">-{formatInteger(file.deletions)}</span>
    </span>
  );
}
