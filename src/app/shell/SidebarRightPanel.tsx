import type { ReactNode } from "react";
import type { RightPanelTab } from "../../features/settings/model/appearance";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { useLocale } from "../../shared/lib/locale";
import { DiffStat } from "./SidebarDiffStat";
import { TAB_LABELS } from "./sidebarTabs";

/** The inset layout's project tools, beside the card. */
export function RightPanel({
  tab,
  tabs,
  onReorder,
  changesLabel,
  hasChangeStats,
  changeAdditions,
  changeDeletions,
  tasksRunning,
  tasksUnseen,
  onTabChange,
  children,
}: {
  tab: RightPanelTab;
  tabs: RightPanelTab[];
  onReorder: (tabs: RightPanelTab[]) => void;
  changesLabel: string;
  hasChangeStats: boolean;
  changeAdditions: number;
  changeDeletions: number;
  tasksRunning: number;
  tasksUnseen: boolean;
  onTabChange: (tab: RightPanelTab) => void;
  children: ReactNode;
}) {
  const sortable = useAnimatedReorder(tabs, onReorder);
  const { t } = useLocale();
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div
        role="tablist"
        aria-label={t("shell.sidebar.project")}
        className="flex h-9 shrink-0 items-center gap-px border-b border-stroke px-2"
      >
        {tabs.map((itemId) => {
          const active = tab === itemId;
          const isChangesTab = itemId === "changes";
          const isTasksTab = itemId === "tasks";
          return (
            <div
              key={itemId}
              ref={(el) => sortable.setItemRef(itemId, el)}
              className="reorder-item workspace-tab relative flex min-w-0 flex-1 touch-none items-stretch"
              onPointerDown={(event) => {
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
                  onTabChange(itemId);
                }}
                className={`flex h-6 min-w-0 flex-1 items-center justify-center self-center rounded-md px-2 text-[12px] leading-none ${
                  active ? "bg-selection text-content" : "text-content/50"
                }`}
              >
                {isChangesTab && hasChangeStats ? (
                  <DiffStat
                    additions={changeAdditions}
                    deletions={changeDeletions}
                  />
                ) : isTasksTab ? (
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="block truncate leading-label">
                      {t(TAB_LABELS[itemId])}
                    </span>
                    {tasksRunning > 0 ? (
                      <span className="tabular-nums text-amber-300/90">
                        {tasksRunning}
                      </span>
                    ) : tasksUnseen ? (
                      <span
                        aria-hidden
                        className="size-1.5 shrink-0 rounded-full bg-emerald-400/90"
                      />
                    ) : null}
                  </span>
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
      {children}
    </div>
  );
}
