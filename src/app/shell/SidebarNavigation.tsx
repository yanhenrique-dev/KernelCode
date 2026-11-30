import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { MOD } from "../../platform/tauri/platform";
import { useLocale } from "../../shared/lib/locale";
import { Search, type IconComponent } from "../../shared/ui/icons";
import { IconButton } from "../../shared/ui/IconButton";
import { RailAction, RailSearch } from "./RailAction";

/** A quiet heading over a group in the inset sidebar, actions at its end. */
export function SidebarSectionLabel({
  label,
  children,
}: {
  label: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-1 px-2 text-[12px] font-medium text-content/[0.58]">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {/* Pulled out so a button's icon, not its padding, lines up with the
          rows' trailing edge (their padding and border). */}
      {children ? <span className="-mr-[5px] flex">{children}</span> : null}
    </div>
  );
}

type SidebarNavItem = {
  label: string;
  icon: IconComponent;
  shortcut?: string;
  active?: boolean;
  dot?: boolean;
  onClick: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
};

/** The inset sidebar's links to the app-wide views, under the project. */
export function SidebarNavList({
  search,
  items,
}: {
  /** The project rail's search field, above the links. */
  search?: { active: boolean; onClick: () => void };
  items: readonly (SidebarNavItem | false | undefined)[];
}) {
  const { t } = useLocale();
  const shown = items.filter((item): item is SidebarNavItem => !!item);
  if (!search && !shown.length) return null;
  return (
    <nav
      aria-label={t("shell.rail.views")}
      className="flex shrink-0 flex-col gap-px px-2 pb-3 pt-1"
    >
      {/* The project rail's search and rows, so the two layouts read the
          same. */}
      {search ? (
        <>
          <RailSearch
            label={t("shell.search.search")}
            icon={Search}
            onClick={search.onClick}
            active={search.active}
            shortcut={`${MOD}K`}
            ariaLabel={t("shell.sidebar.search_keys", { keys: `${MOD}K` })}
          />
          <div className="mt-0.5" />
        </>
      ) : null}
      {shown.map(
        ({
          label,
          icon,
          shortcut,
          active,
          dot,
          onClick,
          onOpenContextMenu,
        }) => (
          <RailAction
            key={label}
            label={label}
            icon={icon}
            shortcut={shortcut}
            active={active}
            dot={dot}
            ariaLabel={
              dot
                ? t("shell.sidebar.new_items_named", { name: label })
                : undefined
            }
            onClick={onClick}
            onOpenContextMenu={onOpenContextMenu}
          />
        ),
      )}
    </nav>
  );
}

export function WorkspaceTitleActions({ onSearch }: { onSearch?: () => void }) {
  const { t } = useLocale();
  if (!onSearch) return null;
  return (
    <div
      className="flex shrink-0 items-center gap-0.5"
      data-tauri-drag-region="false"
    >
      <IconButton
        label={t("shell.sidebar.go_to_file_keys", { keys: `${MOD}P` })}
        onClick={onSearch}
      >
        <Search className="size-3.5" strokeWidth={1.75} />
      </IconButton>
    </div>
  );
}

export function SessionsHeaderButton({
  label,
  active = false,
  open = false,
  hasPopup = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  open?: boolean;
  hasPopup?: boolean;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={open}
      aria-haspopup={hasPopup ? "menu" : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
      className={`relative z-50 grid size-7 place-items-center rounded-[7px] text-content/60 hover:bg-content/10 hover:text-content ${
        open || active ? "bg-selection text-content" : ""
      }`}
    >
      {children}
    </button>
  );
}
