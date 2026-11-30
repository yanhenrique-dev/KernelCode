import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FolderPlus,
  FoldVertical,
  Search,
} from "../../../shared/ui/icons";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { MOD } from "../../../platform/tauri/platform";
import { PaneHeader } from "../../../shared/ui/PaneHeader";

type Props = {
  compact: boolean;
  cwd: string;
  name: string;
  rootOpen: boolean;
  dragOverPath: string | null;
  onNewFile: () => void;
  onNewFolder: () => void;
  onCollapseAll: () => void;
  onSearch?: () => void;
  onRootClick: () => void;
  onRootMenu: (e: ReactMouseEvent<HTMLButtonElement>) => void;
};

export function FileTreeHeader({
  compact,
  cwd,
  name,
  rootOpen,
  dragOverPath,
  onNewFile,
  onNewFolder,
  onCollapseAll,
  onSearch,
  onRootClick,
  onRootMenu,
}: Props) {
  const { t } = useLocale();
  return (
    <>
      <PaneHeader
        compact={compact}
        role="toolbar"
        aria-label={t("shell.sidebar.explorer")}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <HeaderIcon label={t("menu.file.new_file")} onClick={onNewFile}>
          <FilePlus className="size-3.5" strokeWidth={1.75} />
        </HeaderIcon>
        <HeaderIcon label={t("menu.file.new_folder")} onClick={onNewFolder}>
          <FolderPlus className="size-3.5" strokeWidth={1.75} />
        </HeaderIcon>
        <HeaderIcon label={t("menu.file.collapse_all")} onClick={onCollapseAll}>
          <FoldVertical className="size-3.5" strokeWidth={1.75} />
        </HeaderIcon>
        {onSearch ? (
          <HeaderIcon
            label={t("shell.search.in_files_short", { mod: MOD })}
            onClick={onSearch}
          >
            <Search className="size-3.5" strokeWidth={1.75} />
          </HeaderIcon>
        ) : null}
      </PaneHeader>
      <div className="flex h-8 shrink-0 items-center">
        <button
          type="button"
          data-explorer-root
          aria-expanded={rootOpen}
          title={cwd}
          onClick={onRootClick}
          onContextMenu={onRootMenu}
          className={`flex min-w-0 flex-1 items-center gap-1 h-full pl-2 text-left outline-none focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent/40 ${
            dragOverPath === cwd ? "bg-selection" : ""
          }`}
        >
          <span className="grid size-4 shrink-0 place-items-center text-content/50">
            {rootOpen ? (
              <ChevronDown className="size-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="size-3.5" strokeWidth={1.75} />
            )}
          </span>
          <span className="min-w-0 truncate text-[11px] font-semibold tracking-[0.08em] text-content/50 uppercase">
            {name}
          </span>
        </button>
      </div>
    </>
  );
}

function HeaderIcon({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick?: () => void;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-6 min-w-0 flex-1 items-center justify-center self-center rounded-md ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/5 hover:text-content"
      }`}
    >
      {children}
    </button>
  );
}
