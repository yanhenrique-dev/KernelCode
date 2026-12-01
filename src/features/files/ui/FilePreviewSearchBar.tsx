import type {
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from "react";
import { ALT, MOD, SHIFT } from "../../../platform/tauri/platform";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronDown, ChevronUp, X } from "../../../shared/ui/icons";

export function FilePreviewSearchBar({
  inputRef,
  query,
  caseSensitive,
  wholeWord,
  regexp,
  current,
  total,
  capped,
  invalid,
  onQueryChange,
  onToggleCaseSensitive,
  onToggleWholeWord,
  onToggleRegexp,
  onStep,
  onClose,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regexp: boolean;
  current: number;
  total: number;
  capped: boolean;
  invalid: boolean;
  onQueryChange: (value: string) => void;
  onToggleCaseSensitive: () => void;
  onToggleWholeWord: () => void;
  onToggleRegexp: () => void;
  onStep: (delta: number) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const noResults = Boolean(query) && total === 0;
  const hasError = noResults || invalid;
  const count = invalid
    ? t("search.find.invalid_regex")
    : noResults
      ? t("search.find.no_results")
      : total > 0
        ? t("search.find.count", {
            current: current + 1,
            total,
            capped: capped ? "+" : "",
          })
        : "";

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onStep(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      if (event.code === "KeyC") {
        event.preventDefault();
        onToggleCaseSensitive();
      } else if (event.code === "KeyW") {
        event.preventDefault();
        onToggleWholeWord();
      } else if (event.code === "KeyR") {
        event.preventDefault();
        onToggleRegexp();
      }
    }
  };

  return (
    <div
      role="search"
      aria-label={t("search.find.in_preview")}
      className="relative z-30 flex h-[35px] shrink-0 items-center gap-1 border-b border-stroke px-2 py-1 text-content"
      onKeyDown={onKeyDown}
    >
      <div
        className={`flex h-[26px] min-w-0 flex-1 items-center rounded-md border bg-content/[0.06] px-2 focus-within:ring-2 focus-within:ring-accent/40 ${
          hasError ? "border-red-400/55" : "border-content/10"
        }`}
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label={t("search.find.find")}
          placeholder={t("search.find.find")}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => onQueryChange(event.currentTarget.value)}
          className="h-6 min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-[12px] text-content outline-none"
        />
        <span
          aria-live="polite"
          className={`w-[13ch] shrink-0 overflow-hidden pl-2 text-right font-mono text-[11px] tabular-nums text-ellipsis whitespace-nowrap ${
            hasError ? "text-red-400" : "text-content/45"
          }`}
        >
          {count}
        </span>
      </div>
      <FindToggle
        label="Aa"
        title={t("search.find.match_case", { alt: ALT })}
        pressed={caseSensitive}
        onClick={onToggleCaseSensitive}
      />
      <FindToggle
        label="ab"
        title={t("search.find.match_whole_word", { alt: ALT })}
        pressed={wholeWord}
        onClick={onToggleWholeWord}
      />
      <FindToggle
        label=".*"
        title={t("search.find.match_regexp", { alt: ALT })}
        pressed={regexp}
        onClick={onToggleRegexp}
      />
      <FindButton
        label={t("search.find.prev_match")}
        title={t("search.find.prev_match_short", { mod: MOD, shift: SHIFT })}
        disabled={total === 0}
        onClick={() => onStep(-1)}
      >
        <ChevronUp className="size-3.5" strokeWidth={1.75} />
      </FindButton>
      <FindButton
        label={t("search.find.next_match")}
        title={t("search.find.next_match_short", { mod: MOD })}
        disabled={total === 0}
        onClick={() => onStep(1)}
      >
        <ChevronDown className="size-3.5" strokeWidth={1.75} />
      </FindButton>
      <FindButton
        label={t("settings.common.close")}
        title={t("search.find.close_escape")}
        onClick={onClose}
      >
        <X className="size-3.5" strokeWidth={1.75} />
      </FindButton>
    </div>
  );
}

function FindToggle({
  label,
  title,
  pressed,
  onClick,
}: {
  label: string;
  title: string;
  pressed: boolean;
  onClick: () => void;
}) {
  const shortcutAt = title.lastIndexOf(" (");
  return (
    <button
      type="button"
      title={title}
      aria-label={shortcutAt >= 0 ? title.slice(0, shortcutAt) : title}
      aria-pressed={pressed}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`grid size-6 shrink-0 place-items-center rounded-md font-mono text-[11px] font-semibold hover:bg-content/10 hover:text-content ${
        pressed ? "bg-accent/25 text-content" : "text-content/60"
      }`}
    >
      {label}
    </button>
  );
}

function FindButton({
  label,
  title,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="grid size-6 shrink-0 place-items-center rounded-md text-content/60 hover:bg-content/10 hover:text-content disabled:opacity-35"
    >
      {children}
    </button>
  );
}
