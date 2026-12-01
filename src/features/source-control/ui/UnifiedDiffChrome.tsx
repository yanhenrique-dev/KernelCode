import type { ReactNode } from "react";
import {
  ChevronDown,
  ChevronUp,
  FoldVertical,
  UnfoldVertical,
} from "../../../shared/ui/icons";
import { formatInteger } from "../../../shared/lib/numbers";
import { useLocale } from "../../../shared/lib/locale";
import { PaneHeader } from "../../../shared/ui/PaneHeader";

type ToolbarProps = {
  count: number;
  additions: number;
  deletions: number;
  hunkCount: number;
  currentHunk: number;
  canCollapse: boolean;
  onNavigate: (direction: number) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
};

export function UnifiedDiffToolbar({
  count,
  additions,
  deletions,
  hunkCount,
  currentHunk,
  canCollapse,
  onNavigate,
  onExpandAll,
  onCollapseAll,
}: ToolbarProps) {
  const { t } = useLocale();
  return (
    <PaneHeader compact role="toolbar" aria-label={t("git.diff.tools")}>
      <span className="shrink-0 text-content/65">
        {count === 1
          ? t("card.files_one", { count: 1 })
          : t("card.files_other", { count })}
      </span>
      <DiffCounts additions={additions} deletions={deletions} />
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <IconButton
          title={t("git.diff.previous_hunk")}
          hint={t("git.diff.previous_hunk.hint")}
          disabled={hunkCount === 0 || currentHunk <= 0}
          onClick={() => onNavigate(-1)}
        >
          <ChevronUp className="size-3.5" />
        </IconButton>
        <span className="min-w-9 select-none text-center text-[10px] font-normal tabular-nums text-content/40">
          <span className="sr-only">{t("git.diff.hunk_position")}</span>
          {hunkCount ? `${currentHunk + 1}/${hunkCount}` : "0/0"}
        </span>
        <IconButton
          title={t("git.diff.next_hunk")}
          hint={t("git.diff.next_hunk.hint")}
          disabled={hunkCount === 0 || currentHunk >= hunkCount - 1}
          onClick={() => onNavigate(1)}
        >
          <ChevronDown className="size-3.5" />
        </IconButton>
        <span className="mx-1 h-3 w-px bg-stroke" />
        <IconButton title={t("diff.view.expand_all")} onClick={onExpandAll}>
          <UnfoldVertical className="size-3.5" />
        </IconButton>
        <IconButton
          title={t("diff.view.collapse_all")}
          disabled={!canCollapse}
          onClick={onCollapseAll}
        >
          <FoldVertical className="size-3.5" />
        </IconButton>
      </div>
    </PaneHeader>
  );
}

export function DiffCounts({
  additions,
  deletions,
}: {
  additions: number;
  deletions: number;
}) {
  if (!additions && !deletions) return null;
  return (
    <span className="flex shrink-0 items-center gap-1.5 font-sans text-[11px] font-medium tabular-nums">
      {additions > 0 ? (
        <span className="text-diff-add-fg">+{formatInteger(additions)}</span>
      ) : null}
      {deletions > 0 ? (
        <span className="text-diff-del-fg">−{formatInteger(deletions)}</span>
      ) : null}
    </span>
  );
}

export function IconButton({
  title,
  hint,
  disabled,
  onClick,
  children,
}: {
  title: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={hint ?? title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-content/45 hover:bg-content/5 hover:text-content disabled:cursor-default disabled:opacity-30"
    >
      {children}
    </button>
  );
}
