import { ChevronRight } from "../../../shared/ui/icons";
import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type {
  TabGroupMenuExtraItem,
  TabGroupMenuRowItem,
} from "./TabGroupMenuTypes";

/** The shared divider inside the scrolling action list. */
export function TabGroupMenuSeparator() {
  return (
    <div
      role="separator"
      className="relative z-[1] my-1 h-px bg-content/10"
    />
  );
}

export function TabGroupMenuRow({
  item,
  onPick,
  onHover,
  onActive,
  rowKey,
  expanded,
}: {
  item: TabGroupMenuRowItem &
    Pick<TabGroupMenuExtraItem, "disabled" | "submenu" | "description">;
  onPick: (anchor: HTMLButtonElement) => void;
  onHover?: (anchor: HTMLButtonElement) => void;
  onActive?: () => void;
  rowKey?: string;
  expanded?: boolean;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      role="menuitem"
      data-menu-row={rowKey}
      disabled={item.disabled}
      aria-haspopup={item.submenu ? "menu" : undefined}
      aria-expanded={item.submenu ? expanded : undefined}
      aria-label={item.description ? item.label : undefined}
      aria-description={item.description}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={(e) => {
        onActive?.();
        onHover?.(e.currentTarget);
      }}
      onFocus={() => onActive?.()}
      onClick={(e) => onPick(e.currentTarget)}
      onKeyDown={(e) => {
        if (item.submenu && e.key === "ArrowRight") {
          e.preventDefault();
          onPick(e.currentTarget);
        }
      }}
      className={`relative z-10 flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] leading-none ${
        item.disabled
          ? "text-content/30"
          : item.danger
            ? "text-red-300/90 hover:bg-red-500/15"
            : rowKey
              ? "text-content"
              : "text-content hover:bg-content/5"
      }`}
    >
      <Icon
        className={`size-3.5 shrink-0 ${
          item.danger ? "text-red-400/80" : "text-content/55"
        }`}
        strokeWidth={1.75}
      />
      <span
        className={`min-w-0 flex-1 leading-label ${item.description ? "py-2" : "truncate"}`}
      >
        {item.label}
        {item.description ? (
          <span className="mt-1 block text-[11px] leading-snug text-content/60">
            {item.description}
          </span>
        ) : null}
      </span>
      {item.submenu ? (
        <ChevronRight
          aria-hidden
          className="size-3.5 shrink-0 text-content/50"
          strokeWidth={1.75}
        />
      ) : null}
      {item.shortcut ? (
        <span className="shrink-0 text-[11px] text-content/40">
          {item.shortcut}
        </span>
      ) : null}
    </button>
  );
}

export function TabGroupMenuMascotSwatch({
  title,
  selected,
  onPick,
  children,
}: {
  title: string;
  selected: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      title={title}
      aria-label={t("ws.mascot_aria", { title })}
      aria-pressed={selected}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      className={`grid size-5 shrink-0 place-items-center rounded-md ${
        selected
          ? "bg-selection-hover ring-1 ring-content/50"
          : "hover:bg-content/8"
      }`}
    >
      {children}
    </button>
  );
}
