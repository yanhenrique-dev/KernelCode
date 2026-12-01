import type { RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { pathKey } from "../../../shared/lib/paths";
import { LAYER } from "../../../shared/lib/layers";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import {
  Check,
  FolderTree,
  GitBranch,
  Loader,
  Plus,
  Search,
} from "../../../shared/ui/icons";
import type { WorktreeFocus } from "../model/worktreeFocus";
import type { WorktreeSwitcherRow } from "./sidebarWorktreeSwitcherTypes";

/** The worktree list and its search/create field, either the project menu's
 * flyout or the standalone switcher's popover. */
export function SidebarWorktreePicker({
  open,
  nested,
  anchor,
  worktreeAnchor,
  searchRef,
  activeOptionRef,
  query,
  creating,
  hasData,
  rows,
  activeIndex,
  canCreate,
  createName,
  focus,
  tabStats,
  creationError,
  switchError,
  error,
  onQueryChange,
  onActiveChange,
  onPick,
  onCreate,
  onDismiss,
}: {
  open: boolean;
  nested: boolean;
  anchor: RefObject<HTMLButtonElement | null>;
  worktreeAnchor: RefObject<HTMLButtonElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  activeOptionRef: RefObject<HTMLButtonElement | null>;
  query: string;
  creating: boolean;
  hasData: boolean;
  rows: WorktreeSwitcherRow[];
  activeIndex: number;
  canCreate: boolean;
  createName: string;
  focus?: WorktreeFocus;
  tabStats?: ReadonlyMap<string, { tabs: number; busy: boolean }>;
  creationError?: string;
  switchError?: string;
  error?: string;
  onQueryChange: (value: string) => void;
  onActiveChange: (index: number) => void;
  onPick: (row: WorktreeSwitcherRow) => void;
  onCreate: () => void;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  return (
    <Popover
      open={open}
      anchor={nested ? worktreeAnchor : anchor}
      side={nested ? "right" : "bottom"}
      align="start"
      gap={nested ? -4 : undefined}
      width={280}
      maxHeight={360}
      layer={nested ? LAYER.submenu : undefined}
      // The project menu owns outside clicks for its flyout.
      onDismiss={nested ? undefined : onDismiss}
      data-project-menu={nested ? true : undefined}
      role="dialog"
      aria-label={t("git.worktree.title")}
      className="flex flex-col overflow-hidden"
    >
      <label className="flex h-11 shrink-0 items-center gap-2.5 border-b border-stroke px-3 text-content/45 focus-within:text-content/70">
        <Search className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="sr-only">{t("git.worktree.search")}</span>
        <input
          ref={searchRef}
          value={query}
          disabled={creating}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("ws.search_or_create")}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              onActiveChange(
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    activeIndex + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            }
            if (event.key === "Enter") {
              event.preventDefault();
              const tree = rows[activeIndex];
              if (tree) onPick(tree);
              else if (canCreate) void onCreate();
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35 disabled:opacity-60"
        />
      </label>
      <div
        role="listbox"
        aria-label={t("git.worktree.title")}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1.5"
      >
        <SlidingMenuList
          activeKey={rows[activeIndex] ? String(activeIndex) : null}
          onActive={(index) => onActiveChange(index)}
        >
          {!hasData && !error ? (
            <div className="flex items-center gap-2 p-2 text-[12px] text-content/50">
              <Loader className="size-3.5 animate-spin motion-reduce:animate-none" />
              {t("git.worktree.loading")}
            </div>
          ) : null}
          {rows.map((tree, index) => {
            const selected = tree.isMain
              ? !focus
              : !!focus && pathKey(focus.path) === pathKey(tree.path);
            return (
              <button
                key={tree.path}
                ref={index === activeIndex ? activeOptionRef : undefined}
                type="button"
                role="option"
                aria-selected={selected}
                title={tree.path}
                disabled={creating}
                data-menu-row={creating ? undefined : index}
                onClick={() => onPick(tree)}
                className="relative z-10 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left disabled:opacity-40"
              >
                {tree.isMain ? (
                  <GitBranch className="size-3.5 shrink-0 text-content/50" />
                ) : (
                  <FolderTree className="size-3.5 shrink-0 text-content/50" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px]">
                    {tree.label}
                  </span>
                  <span className="block truncate text-[10px] text-content/40">
                    {tree.detail}
                  </span>
                </span>
                <OpenTabs stats={tabStats?.get(pathKey(tree.path))} />
                {selected ? <Check className="size-3.5 shrink-0" /> : null}
              </button>
            );
          })}
        </SlidingMenuList>
        {hasData && rows.length === 0 ? (
          <p className="px-2.5 py-5 text-center text-[12px] text-content/45">
            {t("git.worktree.no_match")}
          </p>
        ) : null}
      </div>
      {creationError || switchError || error ? (
        <p role="alert" className="px-2 py-2 text-[11px] text-red-400">
          {creationError || switchError || error}
        </p>
      ) : null}
      {canCreate ? (
        <div className="shrink-0 border-t border-stroke p-1.5">
          <button
            type="button"
            disabled={creating}
            onClick={onCreate}
            title={t("ws.create_named", { name: createName })}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-content/75 hover:bg-content/8 hover:text-content disabled:opacity-60"
          >
            {creating ? (
              <Loader className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
            ) : (
              <Plus className="size-4 shrink-0" strokeWidth={1.75} />
            )}
            <span className="min-w-0 truncate">
              {t("ws.create_named", { name: createName })}
            </span>
          </button>
        </div>
      ) : null}
    </Popover>
  );
}

/** Tabs a worktree keeps open while another one is shown. */
function OpenTabs({ stats }: { stats?: { tabs: number; busy: boolean } }) {
  const { t } = useLocale();
  if (!stats?.tabs) return null;
  const tabs = t(
    stats.tabs === 1
      ? "git.worktree.open_tabs_one"
      : "git.worktree.open_tabs_other",
    { n: stats.tabs },
  );
  const label = `${tabs}${stats.busy ? t("git.worktree.working_suffix") : ""}`;
  return (
    <span
      title={label}
      aria-label={label}
      className="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-content/40"
    >
      {stats.busy ? (
        <span className="size-1.5 animate-pulse motion-reduce:animate-none rounded-full bg-accent" />
      ) : null}
      {stats.tabs}
    </span>
  );
}
