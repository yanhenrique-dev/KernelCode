import type { PointerEvent as ReactPointerEvent } from "react";

import type { SidebarTabId } from "../../features/settings/model/appearance";
import { useLocale } from "../../shared/lib/locale";
import { DiffStat } from "./SidebarDiffStat";
import { TAB_LABELS } from "./sidebarTabs";

type TabsSortable<T extends string> = {
  setItemRef: (id: T, element: HTMLElement | null) => void;
  onItemPointerDown: (id: T, event: ReactPointerEvent) => void;
  consumeClick: () => boolean;
};

type Props<T extends string> = {
  tabs: readonly T[];
  activeTab: SidebarTabId;
  sortable: TabsSortable<T>;
  changesLabel: string;
  hasChangeStats: boolean;
  changeAdditions: number;
  changeDeletions: number;
  onPick: (tab: SidebarTabId) => void;
  className?: string;
};

/** The sidebar's tab strip, used both beside the open rail and in the compact shell. */
export function SidebarTabs<T extends SidebarTabId>({
  tabs,
  activeTab,
  sortable,
  changesLabel,
  hasChangeStats,
  changeAdditions,
  changeDeletions,
  onPick,
  className = "flex h-9 shrink-0 items-center gap-px border-b border-stroke px-2",
}: Props<T>) {
  const { t } = useLocale();
  return (
    <div role="tablist" aria-label={t("shell.sidebar.workspace")} className={className}>
      {tabs.map((itemId) => {
        const active = activeTab === itemId;
        const isChangesTab = itemId === "changes";
        return (
          <div
            key={itemId}
            ref={(element) => sortable.setItemRef(itemId, element)}
            className="reorder-item workspace-tab relative flex min-w-0 flex-1 touch-none items-stretch"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              sortable.onItemPointerDown(itemId, event);
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={isChangesTab ? changesLabel : undefined}
              data-tauri-drag-region="false"
              onClick={() => {
                if (sortable.consumeClick()) return;
                onPick(itemId);
              }}
              className={`flex h-[26px] min-w-0 flex-1 items-center justify-center self-center rounded-[7px] border px-2 text-[12px] leading-none ${
                active
                  ? "border-content/10 bg-selection text-content"
                  : "border-transparent text-content/60"
              }`}
            >
              {isChangesTab && hasChangeStats ? (
                <DiffStat
                  additions={changeAdditions}
                  deletions={changeDeletions}
                />
              ) : (
                <span className="block truncate leading-label">
                  {t(TAB_LABELS[itemId])}
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
