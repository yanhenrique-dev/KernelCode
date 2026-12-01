import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Translate } from "../../../shared/lib/locale";
import type { DiffViewport } from "../hooks/useDiffViewport";
import {
  DIFF_FILE_HEADER_PX,
  type ReviewDocument,
  type UnifiedDiffFileModel,
} from "../model/unifiedDiffDocument";
import { windowRows } from "../model/unifiedDiffWindow";

export type InitialExpansion = "all" | "first" | "none";
type PendingJump = { kind: "file" | "hunk"; key: string };

type Args = {
  files: readonly UnifiedDiffFileModel[];
  fileKey: string;
  initialExpansion: InitialExpansion;
  focusPath?: string;
  focusId?: string;
  document: ReviewDocument;
  indices: Map<string, number>;
  byId: Map<string, UnifiedDiffFileModel>;
  setOpen: Dispatch<SetStateAction<Set<string>>>;
  viewportTop: number;
  currentViewport: RefObject<DiffViewport>;
  isVisible: boolean;
  scrollTo: (top: number) => void;
  measure: () => void;
  t: Translate;
};

/** Owns fold memory, focus jumps, hunk navigation and scroll anchoring, so the
 * view component only composes the document it renders. */
export function useUnifiedDiffNavigation({
  files,
  fileKey,
  initialExpansion,
  focusPath,
  focusId,
  document,
  indices,
  byId,
  setOpen,
  viewportTop,
  currentViewport,
  isVisible,
  scrollTo,
  measure,
  t,
}: Args) {
  const [pending, setPending] = useState<PendingJump | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const known = useRef({
    ids: new Set(files.map((file) => file.id)),
    mode: initialExpansion,
  });

  // Preserve deliberate folds when a file is staged, removed, or added.
  useLayoutEffect(() => {
    const previous = known.current;
    const ids = new Set(files.map((file) => file.id));
    setOpen((current) => {
      if (previous.mode !== initialExpansion)
        return initialOpen(files, initialExpansion);
      const next = new Set([...current].filter((id) => ids.has(id)));
      if (initialExpansion === "all")
        for (const id of ids) if (!previous.ids.has(id)) next.add(id);
      if (
        initialExpansion === "first" &&
        previous.ids.size === 0 &&
        files[0]
      )
        next.add(files[0].id);
      return sameSet(current, next) ? current : next;
    });
    known.current = { ids, mode: initialExpansion };
  }, [fileKey, initialExpansion, files, setOpen]);

  const resolvedFocus =
    focusId ??
    files.find((file) => file.path === focusPath || file.id === focusPath)?.id;
  useLayoutEffect(() => {
    if (!resolvedFocus) return;
    setOpen((current) =>
      current.has(resolvedFocus)
        ? current
        : new Set(current).add(resolvedFocus),
    );
    setPending({ kind: "file", key: resolvedFocus });
  }, [resolvedFocus, setOpen]);

  const previousDocument = useRef<ReviewDocument | null>(null);
  useLayoutEffect(() => {
    if (!isVisible) return;
    const previous = previousDocument.current;
    previousDocument.current = document;
    if (pending) {
      const target =
        pending.kind === "file"
          ? document.fileRows.get(pending.key)
          : indices.get(pending.key);
      if (target != null) {
        scrollTo(
          Math.max(
            0,
            document.offsets[target] -
              (pending.kind === "hunk" ? DIFF_FILE_HEADER_PX + 8 : 0),
          ),
        );
        const fileId = document.rows[target]?.fileId;
        if (
          fileId &&
          byId.get(fileId)?.emptyMessage !==
            t("settings.worktrees.picker_loading_short")
        )
          setPending(null);
      }
      return;
    }
    // Padding changes from virtualization never become browser scroll anchors.
    // Data changes above the reader are anchored to the actual source row.
    if (previous && previous !== document && previous.rows.length) {
      const top = currentViewport.current.top;
      const anchor = windowRows(previous.rows, top, top + 1, 0, previous).start;
      const row = previous.rows[anchor];
      if (row) {
        const next = indices.get(row.key) ?? document.fileRows.get(row.fileId);
        if (next != null) {
          const delta = indices.has(row.key)
            ? top - previous.offsets[anchor]
            : 0;
          const nextTop = document.offsets[next] + delta;
          if (Math.abs(nextTop - top) > 0.5) scrollTo(nextTop);
        }
      }
    }
    measure();
  }, [
    document,
    pending,
    byId,
    indices,
    scrollTo,
    measure,
    currentViewport,
    isVisible,
    t,
  ]);

  const currentHunk = currentHunkIndex(
    document,
    viewportTop + DIFF_FILE_HEADER_PX + 8,
  );
  const navigate = useCallback(
    (direction: number) => {
      const current = currentHunkIndex(
        document,
        currentViewport.current.top + DIFF_FILE_HEADER_PX + 8,
      );
      const index = Math.max(
        0,
        Math.min(document.hunks.length - 1, current + direction),
      );
      const target = document.hunks[index];
      if (!target) return;
      setOpen((current) =>
        current.has(target.fileId)
          ? current
          : new Set(current).add(target.fileId),
      );
      setPending({ kind: "hunk", key: target.key });
    },
    [document, currentViewport, setOpen],
  );
  const stopJump = () => {
    if (pendingRef.current) setPending(null);
  };
  return {
    currentHunk,
    navigate,
    resolvedFocus,
    stopJump,
  };
}

export function initialOpen(
  files: readonly UnifiedDiffFileModel[],
  mode: InitialExpansion,
) {
  return new Set(
    mode === "all"
      ? files.map((file) => file.id)
      : mode === "first" && files[0]
        ? [files[0].id]
        : [],
  );
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  return a.size === b.size && [...a].every((key) => b.has(key));
}

function currentHunkIndex(document: ReviewDocument, top: number) {
  let found = -1;
  let first = -1;
  for (let index = 0; index < document.hunks.length; index++) {
    const hunk = document.hunks[index];
    if (hunk.rowIndex == null) continue;
    if (first === -1) first = index;
    if (document.offsets[hunk.rowIndex] > top + 0.5) break;
    found = index;
  }
  return found === -1 ? first : found;
}
