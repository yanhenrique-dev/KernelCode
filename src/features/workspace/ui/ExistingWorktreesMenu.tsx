import type { RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { Worktree, Worktrees } from "./workspacePickerTypes";
import { prettyCwd } from "../../../shared/lib/paths";
import { ChevronRight, FolderTree, Loader } from "../../../shared/ui/icons";
import { LAYER } from "../../../shared/lib/layers";
import { Popover } from "../../../shared/ui/Popover";

const SUBMENU_GAP = 4;

export function ExistingWorktreesMenu({
  buttonRef,
  open,
  menuOpen,
  data,
  loadError,
  worktrees,
  busyPath,
  pickError,
  onOpen,
  onClose,
  onScheduleClose,
  onSelect,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  open: boolean;
  menuOpen: boolean;
  data?: Worktrees;
  loadError?: string;
  worktrees: Worktree[];
  busyPath?: string;
  pickError?: string;
  onOpen: () => void;
  onClose: () => void;
  onScheduleClose: () => void;
  onSelect: (tree: Worktree) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={onOpen}
        onMouseLeave={onScheduleClose}
        onFocus={onOpen}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            onOpen();
          }
          if (event.key === "ArrowLeft" && menuOpen) {
            event.preventDefault();
            onClose();
          }
        }}
        className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content/80 hover:bg-content/8 hover:text-content ${
          menuOpen ? "bg-selection text-content" : ""
        }`}
      >
        <FolderTree aria-hidden className="size-4 shrink-0 text-content/55" />
        <span className="flex-1">{t("ws.existing_worktree")}</span>
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-content/45" />
      </button>
      <Popover
        open={open && menuOpen}
        anchor={buttonRef}
        side="right"
        gap={SUBMENU_GAP}
        width={300}
        maxHeight={320}
        layer={LAYER.submenu}
        role="menu"
        aria-label={t("ws.existing")}
        data-existing-worktrees-submenu
        className="flex flex-col overflow-hidden p-1.5"
        onMouseEnter={onOpen}
        onMouseLeave={onScheduleClose}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            onClose();
            buttonRef.current?.focus();
          }
        }}
      >
        {!data && !loadError ? (
          <p className="flex items-center gap-2 px-2 py-3 text-[12px] text-content/50">
            <Loader aria-hidden className="size-3.5 animate-spin" />
            {t("ws.loading_worktrees")}
          </p>
        ) : null}
        <div className="min-h-0 overflow-y-auto">
          {worktrees.map((tree) => (
            <button
              key={tree.path}
              type="button"
              role="menuitem"
              title={tree.path}
              disabled={!!busyPath}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(tree)}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-content/80 hover:bg-content/8 hover:text-content disabled:opacity-40"
            >
              {busyPath === tree.path ? (
                <Loader aria-hidden className="size-4 shrink-0 animate-spin text-content/55" />
              ) : (
                <FolderTree aria-hidden className="size-4 shrink-0 text-content/55" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">
                  {tree.branch ??
                    t("ws.detached_named", {
                      hash: tree.head.slice(0, 7),
                    })}
                </span>
                <span className="block truncate font-mono text-[10px] text-content/40">
                  {prettyCwd(tree.path)}
                </span>
              </span>
            </button>
          ))}
          {data && worktrees.length === 0 ? (
            <p className="px-2 py-3 text-[12px] text-content/50">
              {t("ws.no_worktrees")}
            </p>
          ) : null}
        </div>
        {pickError || loadError ? (
          <p
            role="alert"
            className="border-t border-stroke px-2 py-2 text-[11px] text-red-400"
          >
            {pickError || loadError}
          </p>
        ) : null}
      </Popover>
    </>
  );
}
