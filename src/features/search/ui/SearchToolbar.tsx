import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { LoaderCircle, Search } from "../../../shared/ui/icons";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import { type SearchScope } from "../model/appSearch";

const SCOPES: { id: SearchScope; labelKey: LocaleKey }[] = [
  { id: "all", labelKey: "search.scope_all" },
  { id: "conversations", labelKey: "search.scope_conversations" },
  { id: "files", labelKey: "search.scope_files" },
  { id: "projects", labelKey: "search.scope_projects" },
];

type Props = {
  tabbed: boolean;
  besideRail: boolean;
  onClose: () => void;
  onToggleSidebar?: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (query: string) => void;
  onQueryKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  loading: boolean;
  scope: SearchScope;
  onScopeChange: (scope: SearchScope) => void;
  hasHits: boolean;
  listId: string;
  activeDescendant?: string;
};

/** Search input, window chrome and the scope selector. */
export function SearchToolbar({
  tabbed,
  besideRail,
  onClose,
  onToggleSidebar,
  inputRef,
  query,
  onQueryChange,
  onQueryKeyDown,
  loading,
  scope,
  onScopeChange,
  hasHits,
  listId,
  activeDescendant,
}: Props) {
  const { t } = useLocale();

  return (
    <>
      <div
        className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
        data-tauri-drag-region="deep"
      >
        {tabbed || besideRail ? null : (
          <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
        )}
        <label className="flex min-w-0 flex-1 items-center gap-2 px-3 text-content/50">
          <Search className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onQueryKeyDown}
            placeholder={t("search.placeholder")}
            aria-label={t("search.label")}
            role="combobox"
            aria-expanded={hasHits}
            aria-autocomplete="list"
            aria-controls={hasHits ? listId : undefined}
            aria-activedescendant={activeDescendant}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            data-tauri-drag-region="false"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none select-text placeholder:text-content/40"
          />
          {loading ? (
            <LoaderCircle
              className="size-3.5 shrink-0 animate-spin text-content/35"
              strokeWidth={1.75}
              aria-hidden />
          ) : null}
        </label>
        {!tabbed ? <WindowControls /> : null}
      </div>

      <div className="flex h-9 shrink-0 items-center gap-px border-b border-stroke px-3">
        {SCOPES.map((item) => {
          const selected = scope === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onScopeChange(item.id)}
              className={`rounded-md px-2 py-1 text-[12px] ${
                selected
                  ? "bg-selection text-content"
                  : "text-content/50 hover:bg-content/5 hover:text-content"
              }`}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>
    </>
  );
}
