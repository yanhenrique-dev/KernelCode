import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronRight } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  leafName,
  validateFileName,
  type NameIssue,
} from "../model/fileName";
import { listCachedDir, peekDir } from "../model/fileTree";
import type { FsEntry } from "../../../platform/tauri/fs";
import { parentPath } from "../../../shared/lib/paths";
import type { OpenFileFn } from "../../search/model/search";
import type { GitStatusMap } from "../../source-control/hooks/useGitFileStatuses";
import { FileTypeIcon } from "./FileTypeIcon";

const GIT_STATUS_COLOR: Record<string, string> = {
  modified: "text-amber-400",
  added: "text-diff-add-fg",
  untracked: "text-diff-add-fg",
  deleted: "text-diff-del-fg",
};
type Creating = { id: number; parent: string; isDir: boolean };


export type TreeCtxValue = {
  expanded: Set<string>;
  selectedPath: string | null;
  creating: Creating | null;
  renaming: string | null;
  cutPath: string | null;
  dragOverPath: string | null;
  epoch: number;
  showExcludedFiles: boolean;
  gitStatuses?: GitStatusMap;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
  onFilePointerDown: (
    path: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
  consumeFileClick: () => boolean;
  onOpenFile: OpenFileFn;
  onCreateCommit: (id: number, raw: string) => Promise<void>;
  onCreateCancel: (id: number) => void;
  onRenameCommit: (path: string, raw: string) => Promise<void>;
  onRenameCancel: () => void;
  onItemContextMenu: (
    entry: { path: string; isDir: boolean },
    e: ReactMouseEvent,
  ) => void;
};

export const TreeCtx = createContext<TreeCtxValue | null>(null);

export function useTree(): TreeCtxValue {
  const ctx = useContext(TreeCtx);
  if (!ctx) throw new Error("TreeCtx missing");
  return ctx;
}
export function TreeChildren({
  parent,
  depth,
  entries,
  loading,
  error,
}: {
  parent: string;
  depth: number;
  entries: FsEntry[] | null;
  loading: boolean;
  error: string | null;
}) {
  const ctx = useTree();
  const creating = ctx.creating;
  const show = creating?.parent === parent;
  const row =
    show && creating ? (
      <NameRow
        key={creating.id}
        depth={depth}
        isDir={creating.isDir}
        siblings={(entries ?? []).map((entry) => entry.name)}
        onCommit={(raw) => ctx.onCreateCommit(creating.id, raw)}
        onCancel={() => ctx.onCreateCancel(creating.id)}
      />
    ) : null;
  const visible = ctx.showExcludedFiles
    ? entries
    : entries?.filter((e) => !e.ignored);
  const folders = visible?.filter((e) => e.isDir) ?? [];
  const files = visible?.filter((e) => !e.isDir) ?? [];
  const pad = { paddingLeft: 28 + depth * 12 };

  return (
    <>
      {error ? (
        <p
          role="alert"
          className="truncate pr-2 text-[12px] text-content/50"
          style={pad}
        >
          {error}
        </p>
      ) : null}
      {show && ctx.creating?.isDir ? row : null}
      {loading && !error ? (
        <p className="pr-2 text-[12px] text-content/50" style={pad}>
          …
        </p>
      ) : null}
      {folders.map((child) => (
        <TreeNode key={child.path} entry={child} depth={depth} />
      ))}
      {show && ctx.creating && !ctx.creating.isDir ? row : null}
      {files.map((child) => (
        <TreeNode key={child.path} entry={child} depth={depth} />
      ))}
    </>
  );
}

export function TreeNode({ entry, depth }: { entry: FsEntry; depth: number }) {
  const {
    expanded,
    selectedPath,
    renaming,
    cutPath,
    dragOverPath,
    epoch,
    gitStatuses,
    onToggle,
    onSelect,
    onFilePointerDown,
    consumeFileClick,
    onOpenFile,
    onRenameCommit,
    onRenameCancel,
    onItemContextMenu,
  } = useTree();
  const open = expanded.has(entry.path);
  const [children, setChildren] = useState<FsEntry[] | null>(() =>
    entry.isDir ? peekDir(entry.path) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const selected = selectedPath === entry.path;
  const editing = renaming === entry.path;
  const gitStatus = entry.isDir
    ? gitStatuses?.dirs.get(entry.path)
    : gitStatuses?.files.get(entry.path);
  const gitColor = gitStatus ? GIT_STATUS_COLOR[gitStatus] : undefined;

  useEffect(() => {
    if (!entry.isDir || !open) return;
    const hit = peekDir(entry.path);
    if (hit) {
      setChildren(hit);
      setError(null);
      return;
    }
    let cancelled = false;
    void listCachedDir(entry.path)
      .then((entries) => {
        if (!cancelled) {
          setChildren(entries);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setChildren([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [entry.isDir, entry.path, open, epoch]);

  const onClick = () => {
    if (consumeFileClick()) return;
    onSelect(entry.path);
    if (entry.isDir) onToggle(entry.path);
    else onOpenFile(entry.path, undefined, { exact: true });
  };

  return (
    <div>
      {editing ? (
        <NameRow
          depth={depth}
          isDir={entry.isDir}
          initial={entry.name}
          selectStem={!entry.isDir}
          // Only the row being renamed needs its sibling list. Reading the
          // parent directory for every row on every tree render was O(rows²).
          siblings={(peekDir(parentPath(entry.path)) ?? [])
            .map((child) => child.name)
            .filter((name) => name !== entry.name)}
          onCommit={(raw) => onRenameCommit(entry.path, raw)}
          onCancel={onRenameCancel}
        />
      ) : (
        <button
          type="button"
          role="treeitem"
          title={entry.path}
          aria-expanded={entry.isDir ? open : undefined}
          onClick={onClick}
          onDoubleClick={() => {
            if (!entry.isDir) {
              onOpenFile(entry.path, undefined, { exact: true, pin: true });
            }
          }}
          onPointerDown={(event) => {
            if (!entry.isDir) onFilePointerDown(entry.path, event);
          }}
          onContextMenu={(e) => onItemContextMenu(entry, e)}
          style={{ paddingLeft: 8 + depth * 12 }}
          className={`flex h-7.5 w-full cursor-default items-center gap-1 pr-2 text-left text-[14px] outline-none focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent/40 leading-none data-[explorer-dragging]:opacity-50 ${
            selected
              ? "bg-selection text-content"
              : "text-content hover:bg-content/5"
          } ${cutPath === entry.path ? "opacity-50" : ""} ${
            dragOverPath === entry.path ? "bg-selection" : ""
          }`}
        >
          <span className="grid size-4 shrink-0 place-items-center text-content/50">
            {entry.isDir ? (
              open ? (
                <ChevronDown className="size-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronRight className="size-3.5" strokeWidth={1.75} />
              )
            ) : null}
          </span>
          <span className="shrink-0">
            <FileTypeIcon name={entry.name} isDir={entry.isDir} isOpen={open} />
          </span>
          <span
            className={`min-w-0 truncate leading-label ${
              entry.ignored ? "italic text-content/50" : (gitColor ?? "")
            }`}
          >
            {entry.name}
          </span>
        </button>
      )}
      {entry.isDir && open ? (
        <TreeChildren
          parent={entry.path}
          depth={depth + 1}
          entries={children}
          loading={children === null && !error}
          error={error}
        />
      ) : null}
    </div>
  );
}

export function NameRow({
  depth,
  isDir,
  initial = "",
  selectStem = false,
  siblings,
  onCommit,
  onCancel,
}: {
  depth: number;
  isDir: boolean;
  initial?: string;
  selectStem?: boolean;
  siblings: string[];
  onCommit: (raw: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const issueId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const [value, setValue] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const issue = validateFileName(value, siblings);
  const leaf = leafName(value);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.scrollIntoView({ block: "nearest" });
    if (!selectStem) return;
    const dot = initial.lastIndexOf(".");
    if (dot > 0) input.setSelectionRange(0, dot);
    else input.select();
  }, [initial, selectStem]);

  const finish = (success: boolean) => {
    if (finished.current) return;
    if (success) {
      const current = validateFileName(value, siblings);
      if (current && current.severity === "error") {
        setAttempted(true);
        return;
      }
      finished.current = true;
      setBusy(true);
      setSubmitError(null);
      void onCommit(value).catch((err: unknown) => {
        finished.current = false;
        setBusy(false);
        setSubmitError(err instanceof Error ? err.message : String(err));
      });
      return;
    }
    finished.current = true;
    onCancel();
  };

  const showIssue =
    submitError ||
    (issue &&
      (issue.severity === "warning" ||
        (issue.kind !== "empty" && value.length > 0) ||
        (issue.kind === "empty" && attempted)));
  const invalid = Boolean(submitError) || issue?.severity === "error";

  return (
    <div>
      <div
        style={{ paddingLeft: 8 + depth * 12 }}
        className="flex h-7.5 w-full items-center gap-1 bg-content/10 pr-2"
      >
        <span className="grid size-4 shrink-0 place-items-center text-content/50">
          {isDir ? (
            <ChevronRight className="size-3.5" strokeWidth={1.75} />
          ) : null}
        </span>
        <span className="shrink-0">
          <FileTypeIcon name={leaf} isDir={isDir} />
        </span>
        <input
          ref={inputRef}
          value={value}
          disabled={busy}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          aria-label={t("files.tree.name_input_aria")}
          aria-invalid={showIssue && invalid ? true : undefined}
          aria-describedby={showIssue ? issueId : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setSubmitError(null);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              finish(true);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              finish(false);
            }
          }}
          onBlur={() => finish(issue === null || issue.severity !== "error")}
          className="h-5 min-w-0 flex-1 rounded-sm bg-content/10 px-1 text-[14px] leading-none text-content outline-none ring-1 ring-accent"
        />
      </div>
      {showIssue ? (
        <NameIssueView
          id={issueId}
          depth={depth}
          issue={issue}
          fallback={submitError}
        />
      ) : null}
    </div>
  );
}

export function NameIssueView({
  id,
  depth,
  issue,
  fallback,
}: {
  id?: string;
  depth: number;
  issue: NameIssue | null;
  fallback: string | null;
}) {
  const { t } = useLocale();
  let body: ReactNode = null;
  if (fallback) {
    body = fallback;
  } else if (issue) {
    switch (issue.kind) {
      case "empty":
        body = t("menu.file.issue_empty");
        break;
      case "slash":
        body = t("menu.file.issue_slash");
        break;
      case "exists":
        body = (
          <>
            {t("menu.file.issue_exists_pre")}{" "}
            <span className="font-semibold">{issue.name}</span>{" "}
            {t("menu.file.issue_exists_post")}
          </>
        );
        break;
      case "invalid":
        body = (
          <>
            {t("menu.file.issue_invalid_pre")}{" "}
            <span className="font-semibold">{issue.name}</span>{" "}
            {t("menu.file.issue_invalid_post")}
          </>
        );
        break;
      case "whitespace":
        body =
          t("menu.file.issue_whitespace")
        break;
    }
  }
  if (!body) return null;
  const error = Boolean(fallback) || !issue || issue.severity === "error";
  return (
    <p
      id={id}
      role={error ? "alert" : undefined}
      className={`pr-2 pb-1 text-[12px] leading-4 ${
        error ? "text-red-400" : "text-amber-400"
      }`}
      style={{ paddingLeft: 28 + depth * 12 }}
    >
      {body}
    </p>
  );
}
