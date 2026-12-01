import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useLocale } from "../../../shared/lib/locale";
import {
  DiffCommentComposer,
  type DiffCommentComposerTarget,
} from "./DiffCommentComposer";
import {
  ReviewDocumentBuilder,
  type ReviewRow,
  type UnifiedDiffFileModel,
} from "../model/unifiedDiffDocument";
import { cachedDiffHighlight } from "../model/diffHighlight";
import { reuseUnchangedById } from "../model/stableDiff";
import { windowRows } from "../model/unifiedDiffWindow";
import { useDiffViewport } from "../hooks/useDiffViewport";
import { useDiffHorizontalScroll } from "./useDiffHorizontalScroll";
import { useUnifiedDiffNavigation } from "./useUnifiedDiffNavigation";
import type { InitialExpansion } from "./useUnifiedDiffNavigation";
import { initialOpen } from "./useUnifiedDiffNavigation";
import { useVisibleHighlights } from "./useDiffHighlights";
import { UnifiedDiffToolbar } from "./UnifiedDiffChrome";
import { UnifiedDiffSurface } from "./UnifiedDiffSurface";
import { ReviewRowView } from "./UnifiedDiffRows";
import type { DiffActions } from "./unifiedDiffActions";
import "./unifiedDiff.css";

export type { UnifiedDiffFileModel } from "../model/unifiedDiffDocument";

type Props = {
  files: UnifiedDiffFileModel[];
  truncated?: boolean;
  fileCount?: number;
  focusPath?: string;
  focusId?: string;
  busyId?: string | null;
  totals?: { additions: number; deletions: number };
  visible?: boolean;
  fill?: boolean;
  fileLayout?: "stacked" | "cards";
  initialExpansion?: InitialExpansion;
  onStageFile?: (id: string) => void;
  onDiscardFile?: (id: string) => void;
  onStageHunk?: (id: string, pos: number) => void;
};

const EMPTY_OPEN = new Set<string>();

export function UnifiedDiffView({
  files,
  truncated,
  fileCount,
  focusPath,
  focusId,
  busyId,
  totals,
  visible: isVisible = true,
  fill = true,
  fileLayout = "stacked",
  initialExpansion = "all",
  onStageFile,
  onDiscardFile,
  onStageHunk,
}: Props) {
  const { t } = useLocale();
  const previousFiles = useRef<UnifiedDiffFileModel[]>([]);
  const stableFiles = useMemo(() => {
    const stable = reuseUnchangedById(previousFiles.current, files);
    previousFiles.current = stable;
    return stable;
  }, [files]);
  const byId = useMemo(
    () => new Map(stableFiles.map((file) => [file.id, file])),
    [stableFiles],
  );
  const fileKey = useMemo(
    () => stableFiles.map((file) => file.id).join("\n"),
    [stableFiles],
  );
  const [open, setOpen] = useState(() =>
    initialOpen(stableFiles, initialExpansion),
  );
  const builder = useRef<ReviewDocumentBuilder | null>(null);
  if (!builder.current) builder.current = new ReviewDocumentBuilder();
  const reviewBuilder = builder.current;
  const document = useMemo(
    () =>
      reviewBuilder.build(
        stableFiles,
        open,
        Boolean(onStageHunk),
        fileLayout === "cards",
        t,
      ),
    [reviewBuilder, stableFiles, open, onStageHunk, fileLayout, t],
  );
  const indices = useMemo(
    () => new Map(document.rows.map((row, index) => [row.key, index])),
    [document],
  );
  const fileSections = useMemo(() => {
    const starts = [...document.fileRows.entries()];
    return starts.map(([fileId, start], index) => ({
      fileId,
      start,
      end: starts[index + 1]?.[1] ?? document.rows.length,
    }));
  }, [document]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const { bindCodeScroller, bindHorizontalBar, syncHorizontal } =
    useDiffHorizontalScroll(content);
  const lockReviewOverscroll = useLockOverscroll<HTMLDivElement>();
  const bindScroller = useCallback(
    (node: HTMLDivElement | null) => {
      scroller.current = node;
      lockReviewOverscroll(fill ? node : null);
    },
    [fill, lockReviewOverscroll],
  );
  const {
    viewport,
    current: currentViewport,
    scrollTo,
    measure,
  } = useDiffViewport(
    content,
    scroller,
    fill,
    isVisible && stableFiles.length > 0,
  );
  const range = isVisible
    ? windowRows(
        document.rows,
        viewport.top,
        viewport.bottom,
        undefined,
        document,
      )
    : { start: 0, end: 0, padTop: 0, padBottom: document.totalHeight };
  const visible = document.rows.slice(range.start, range.end);
  const sections = fileSections.filter(
    (section) => section.end > range.start && section.start < range.end,
  );
  const visibleFiles = [
    ...new Set(
      visible.filter((row) => row.type === "line").map((row) => row.fileId),
    ),
  ].join("\n");
  useVisibleHighlights(stableFiles, visibleFiles);
  const { currentHunk, navigate, resolvedFocus, stopJump } =
    useUnifiedDiffNavigation({
      files: stableFiles,
      fileKey,
      initialExpansion,
      focusPath,
      focusId,
      document,
      indices,
      byId,
      setOpen,
      viewportTop: viewport.top,
      currentViewport,
      isVisible,
      scrollTo,
      measure,
      t,
    });
  const [comment, setComment] = useState<{
    path: string;
    target: DiffCommentComposerTarget;
  } | null>(null);
  const latest = useRef({ onStageFile, onDiscardFile, onStageHunk });
  latest.current = { onStageFile, onDiscardFile, onStageHunk };
  const actions = useMemo<DiffActions>(
    () => ({
      toggle: (id) =>
        setOpen((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        }),
      stage: (id) => latest.current.onStageFile?.(id),
      discard: (id) => latest.current.onDiscardFile?.(id),
      stageHunk: (id, pos) => latest.current.onStageHunk?.(id, pos),
      comment: (path, line, anchor) =>
        setComment({ path, target: { line, anchor } }),
    }),
    [],
  );

  const count = fileCount ?? stableFiles.length;
  const additions =
    totals?.additions ??
    stableFiles.reduce((sum, file) => sum + file.additions, 0);
  const deletions =
    totals?.deletions ??
    stableFiles.reduce((sum, file) => sum + file.deletions, 0);
  const gutterWidth = document.numberWidth * 2 + 24 + 3;
  const surfaceStyle = {
    "--diff-number-width": `${document.numberWidth}px`,
    "--diff-gutter-width": `${gutterWidth}px`,
    "--diff-code-min-width": `calc(${document.maxColumns + 2}ch + 24px)`,
  } as CSSProperties;
  const renderRow = (row: ReviewRow, lane: "gutter" | "code" = "code") => {
    const file = byId.get(row.fileId);
    if (!file) return null;
    return (
      <ReviewRowView
        key={row.key}
        row={row}
        lane={lane}
        file={file}
        expanded={open.has(file.id)}
        focused={resolvedFocus === file.id}
        busy={busyId === file.id}
        cards={fileLayout === "cards"}
        actions={actions}
        stageable={Boolean(onStageFile)}
        discardable={Boolean(onDiscardFile)}
        stickyHeader={fill && fileLayout === "stacked"}
        tokens={
          row.type === "line"
            ? cachedDiffHighlight(file)?.get(row.line)
            : undefined
        }
      />
    );
  };
  if (stableFiles.length === 0)
    return (
      <p className="px-4 py-6 text-[13px] text-content/45">{t("diff.view.empty")}</p>
    );

  return (
    <div
      tabIndex={-1}
      className={
        fill
          ? "diff-review flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          : "diff-review min-w-0"
      }
      style={surfaceStyle}
      onWheelCapture={stopJump}
      onTouchStartCapture={stopJump}
      onPointerDownCapture={(event) => {
        stopJump();
        const inField =
          event.target instanceof Element &&
          event.target.closest("input, textarea, [contenteditable=true]");
        if (!inField) event.currentTarget.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (
          event.altKey &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          (event.key === "ArrowDown" || event.key === "ArrowUp") &&
          !(
            event.target instanceof Element &&
            event.target.closest("input, textarea, [contenteditable=true]")
          )
        ) {
          event.preventDefault();
          event.stopPropagation();
          navigate(event.key === "ArrowDown" ? 1 : -1);
        }
      }}
    >
      <UnifiedDiffToolbar
        count={count}
        additions={additions}
        deletions={deletions}
        hunkCount={document.hunks.length}
        currentHunk={currentHunk}
        canCollapse={open.size > 0}
        onNavigate={navigate}
        onExpandAll={() =>
          setOpen(new Set(stableFiles.map((file) => file.id)))
        }
        onCollapseAll={() => setOpen(EMPTY_OPEN)}
      />
      {truncated ? (
        <p className="border-b border-stroke px-3 py-2 text-[12px] text-content/45">
          {t("diff.view.too_large_partial")}
        </p>
      ) : null}
      <UnifiedDiffSurface
        fill={fill}
        document={document}
        sections={sections}
        range={range}
        renderRow={renderRow}
        content={content}
        bindScroller={bindScroller}
        bindCodeScroller={bindCodeScroller}
        bindHorizontalBar={bindHorizontalBar}
        syncHorizontal={syncHorizontal}
      />
      {comment ? (
        <DiffCommentComposer
          path={comment.path}
          target={comment.target}
          onDismiss={() => setComment(null)}
        />
      ) : null}
    </div>
  );
}
