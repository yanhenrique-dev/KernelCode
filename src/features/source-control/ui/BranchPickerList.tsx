import { useEffect, useRef } from "react";

import { Check, GitBranch } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import type { BranchRow } from "./BranchPickerModel";

export function BranchPickerList({
  rows,
  active,
  busy,
  emptyLabel,
  onActive,
  onPick,
}: {
  rows: BranchRow[];
  active: number;
  busy: boolean;
  emptyLabel: string;
  onActive: (index: number) => void;
  onPick: (row: BranchRow) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (rows.length === 0) {
    return (
      <div className="min-h-0 flex-1 px-3 py-4 text-[12px] text-content/50">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.branch.list")}
      className="min-h-0 flex-1 overflow-y-auto overscroll-none px-1.5 py-1.5"
    >
      <SlidingMenuList
        activeKey={rows[active] ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {rows.map((row, index) => {
          const highlighted = index === active;
          const selected = row.branch.current;
          return (
            <button
              key={`${row.branch.remote ?? "local"}:${row.branch.name}`}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={selected}
              disabled={busy}
              data-menu-row={busy ? undefined : index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(row)}
              className={`relative z-10 flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] disabled:opacity-60 ${
                selected ? "bg-selection text-content" : "text-content"
              }`}
            >
              {selected ? (
                <Check className="size-3.5 shrink-0" strokeWidth={1.75} />
              ) : (
                <GitBranch
                  className="size-3.5 shrink-0 text-content/50"
                  strokeWidth={1.75}
                />
              )}
              <span
                className={`min-w-0 flex-1 truncate ${selected ? "font-medium" : ""}`}
              >
                {row.branch.name}
              </span>
              {row.branch.remote ? (
                <span className="shrink-0 rounded bg-content/6 px-1.5 py-0.5 text-[10px] text-content/40">
                  {row.branch.remote}
                </span>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}
