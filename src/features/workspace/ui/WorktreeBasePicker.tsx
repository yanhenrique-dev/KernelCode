import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Check, GitBranch, Search } from "../../../shared/ui/icons";
import { GitPickerTrigger } from "../../source-control/ui/GitPickerTrigger";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";

type BaseBranch = { name: string; remote: string | null };

function branchRef(branch: BaseBranch): string {
  return branch.remote ? `${branch.remote}/${branch.name}` : branch.name;
}

export function WorktreeBasePicker({
  branches,
  selected,
  loading,
  enabled,
  onChange,
  onClose,
  onOpenChange,
  popoverSide = "top",
  initialOpen = false,
}: {
  branches: BaseBranch[];
  selected: string;
  loading: boolean;
  enabled: boolean;
  onChange: (base: string) => void;
  onClose?: () => void;
  initialOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  popoverSide?: "top" | "bottom";
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(initialOpen);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  useEffect(() => () => onOpenChangeRef.current?.(false), []);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const anchor = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const unique = new Map<string, BaseBranch>();
    for (const branch of branches) unique.set(branchRef(branch), branch);
    return [...unique.values()].filter((branch) =>
      branchRef(branch).toLowerCase().includes(needle),
    );
  }, [branches, query]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => search.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  useEffect(() => {
    setActive((index) => Math.max(0, Math.min(index, rows.length - 1)));
  }, [rows.length]);
  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);

  const dismiss = () => {
    setOpen(false);
    setQuery("");
    onClose?.();
  };

  return (
    <div ref={anchor} className="relative flex min-w-0 shrink-0">
      <GitPickerTrigger
        disabled={!enabled}
        title={t("ws.create_from", { base: selected })}
        aria-label={t("ws.create_worktree_from", { base: selected })}
        aria-haspopup="dialog"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
        label={t("ws.from", { base: selected })}
        loading={loading}
      />
      <Popover
        open={open}
        anchor={anchor}
        side={popoverSide}
        width={280}
        minHeight={160}
        maxHeight={280}
        onDismiss={dismiss}
        role="dialog"
        aria-label={t("ws.base_title")}
        className="flex flex-col overflow-hidden"
      >
        <label className="flex shrink-0 items-center gap-2 border-b border-stroke px-2 py-2.5 text-content/50 focus-within:border-content/20">
          <Search aria-hidden className="size-3.5 shrink-0" />
          <input
            ref={search}
            value={query}
            placeholder={t("ws.base_search_ph")}
            aria-label={t("ws.base_search")}
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) =>
                  Math.max(
                    0,
                    Math.min(
                      rows.length - 1,
                      index + (event.key === "ArrowDown" ? 1 : -1),
                    ),
                  ),
                );
              }
              if (event.key === "Enter" && rows[active]) {
                event.preventDefault();
                onChange(branchRef(rows[active]));
                dismiss();
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/40"
          />
        </label>
        <div
          role="listbox"
          aria-label={t("ws.base_list")}
          className="min-h-0 flex-1 overflow-y-auto p-1.5"
        >
          <SlidingMenuList
            activeKey={rows[active] ? String(active) : null}
            onActive={(index) => setActive(index)}
          >
            {rows.map((branch, index) => {
              const ref = branchRef(branch);
              const selectedRow = ref === selected;
              return (
                <button
                  key={ref}
                  type="button"
                  role="option"
                  aria-selected={selectedRow}
                  data-menu-row={index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(ref);
                    dismiss();
                  }}
                  className={`relative z-10 flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${
                    selectedRow
                      ? "bg-selection text-content"
                      : "text-content/80"
                  }`}
                >
                  {selectedRow ? (
                    <Check aria-hidden className="size-3.5 shrink-0" />
                  ) : (
                    <GitBranch aria-hidden className="size-3.5 shrink-0 text-content/45" />
                  )}
                  <span
                    className={`min-w-0 flex-1 truncate ${selectedRow ? "font-medium" : ""}`}
                  >
                    {ref}
                  </span>
                </button>
              );
            })}
          </SlidingMenuList>
          {rows.length === 0 ? (
            <p className="px-2 py-3 text-[12px] text-content/45">
              {t("ws.no_matching_branches")}
            </p>
          ) : null}
        </div>
      </Popover>
    </div>
  );
}
