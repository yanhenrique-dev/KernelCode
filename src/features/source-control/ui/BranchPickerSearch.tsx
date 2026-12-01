import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from "react";

import { Search } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

export function BranchPickerSearch({
  inputRef,
  value,
  busy,
  onChange,
  onKeyDown,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  busy: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
}) {
  const { t } = useLocale();
  return (
    <label className="flex shrink-0 items-center gap-2 border-b border-stroke px-3 py-2.5 text-content/50">
      <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
      <input
        ref={inputRef}
        type="text"
        value={value}
        placeholder={t("picker.branch.search_ph")}
        aria-label={t("picker.branch.search_label")}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        disabled={busy}
        className="min-w-0 flex-1 bg-transparent font-sans text-[13px] text-content outline-none placeholder:text-content/40 disabled:opacity-60"
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}
