import { useRef, useState } from "react";
import { Search, ListFilter } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { SessionFiltersMenu } from "../../sessions/ui/SessionFiltersMenu";
import {
  hasActiveSessionFilters,
  type SessionSidebarFilters,
} from "../../sessions/model/sessionFilters";
import type { HarnessId } from "../../sessions/model/session";

/** The sidebar's session search and filters, over the Mono's sessions. */
export function MonoOverviewSearchBar({
  query,
  onQueryChange,
  filters,
  onFiltersChange,
  harnesses,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  filters: SessionSidebarFilters;
  onFiltersChange: (filters: SessionSidebarFilters) => void;
  harnesses: HarnessId[];
}) {
  const { t } = useLocale();
  const filterButton = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const active = hasActiveSessionFilters(filters);
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
      <div className="relative flex h-7 min-w-0 flex-1 items-center">
        <Search aria-hidden className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
        <input
          type="text"
          value={query}
          placeholder={t("monos.search.placeholder")}
          aria-label={t("monos.search.aria")}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !query) return;
            event.preventDefault();
            event.stopPropagation();
            onQueryChange("");
          }}
          className="h-full w-full min-w-0 rounded-md bg-transparent py-0 pl-7 pr-2 text-[12px] text-content outline-none placeholder:text-content/35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        />
      </div>
      <button
        ref={filterButton}
        type="button"
        title={t("shell.filters.filter_sessions")}
        aria-label={t("shell.filters.filter_sessions")}
        aria-expanded={!!menu}
        aria-haspopup="menu"
        onClick={() => {
          if (menu) return setMenu(null);
          const rect = filterButton.current?.getBoundingClientRect();
          if (rect) setMenu({ x: rect.right - 228, y: rect.bottom + 2 });
        }}
        className={`grid size-6 place-items-center rounded-md text-content/50 hover:bg-content/10 hover:text-content ${
          menu || active ? "bg-selection text-content" : ""
        }`}
      >
        <ListFilter aria-hidden className="size-3" strokeWidth={1.75} />
      </button>
      {menu ? (
        <SessionFiltersMenu
          x={menu.x}
          y={menu.y}
          harnesses={harnesses}
          unavailableOption
          filters={filters}
          onChange={onFiltersChange}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}
