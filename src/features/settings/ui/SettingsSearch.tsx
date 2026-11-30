import { useLocale } from "../../../shared/lib/locale";
import { Search, X } from "../../../shared/ui/icons";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Popover } from "../../../shared/ui/Popover";
import {
  INSET_LAYOUT_DEFAULT,
  loadInsetLayout,
  subscribeInsetLayout,
} from "../model/appearance";
import {
  searchSettings,
  type SettingsSearchResult,
  type SettingsSectionId,
} from "../model/settings";

/** Jumps to any setting by name, including ones on another page. */
export function SettingsSearch({
  onReveal,
}: {
  onReveal: (section: SettingsSectionId, settingId: string | null) => void;
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const results = useMemo(
    () => searchSettings(query, undefined, { inset: insetLayout }, t),
    [query, insetLayout, t],
  );
  const open = query.trim().length > 0;
  const activeId =
    open && results[active] != null ? `${listId}-opt-${active}` : undefined;

  useEffect(() => setActive(0), [query]);

  const go = (result: SettingsSearchResult | undefined) => {
    if (!result) return;
    onReveal(result.section, result.settingId);
    setQuery("");
    input.current?.blur();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (query) setQuery("");
      else input.current?.blur();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(results.length - 1, index + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    }
  };

  return (
    <div ref={root} className="relative shrink-0">
      <label className="flex h-7 w-48 items-center gap-2 rounded-md border border-content/10 px-2 text-content/45 focus-within:border-content/20">
        <Search aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
        <input
          ref={input}
          role="combobox"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("settings.search.placeholder")}
          aria-label={t("settings.search.aria")}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
        />
        {query ? (
          <button
            type="button"
            aria-label={t("settings.search.clear")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
            className="grid size-4 shrink-0 place-items-center rounded text-content/45 hover:text-content"
          >
            <X aria-hidden className="size-3" strokeWidth={2} />
          </button>
        ) : null}
      </label>
      <Popover
        open={open}
        anchor={root}
        side="bottom"
        align="end"
        width={300}
        maxHeight={320}
        onDismiss={(reason) => {
          setQuery("");
          if (reason === "escape") input.current?.focus();
        }}
        id={listId}
        role={results.length === 0 ? "status" : "listbox"}
        aria-label={t("settings.search.results_aria")}
        className="overflow-y-auto overscroll-contain p-1"
      >
        {results.length === 0 ? (
          <p className="px-2 py-1.5 text-[12px] text-content/45">
            {t("settings.search.empty")}
          </p>
        ) : (
          results.map((result, index) => (
            <button
              key={`${result.section}:${result.settingId ?? "*"}`}
              id={`${listId}-opt-${index}`}
              type="button"
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => go(result)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] ${
                index === active
                  ? "bg-selection text-content"
                  : "text-content hover:bg-content/5"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{result.label}</span>
              <span className="shrink-0 text-[11px] text-content/40">
                {result.settingId
                  ? result.sectionLabel
                  : t("settings.search.page_badge")}
              </span>
            </button>
          ))
        )}
      </Popover>
    </div>
  );
}
