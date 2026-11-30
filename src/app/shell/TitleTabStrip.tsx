import {
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Plus,
  Search,
  StickyNote,
  Terminal,
  X,
  Zap,
} from "../../shared/ui/icons";
import {
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useLocale } from "../../shared/lib/locale";
import type { HarnessId } from "../../features/sessions/model/session";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import type { TabMotionEntry } from "../../features/workspace/hooks/useTabCloseMotion";
import { TabWidthMotion } from "../../shared/ui/TabWidthMotion";
import { FileTypeIcon } from "../../features/files/ui/FileTypeIcon";
import { HarnessIcon } from "../../features/sessions/ui/HarnessIcon";
import { TerminalSpinner } from "../../features/sessions/ui/TerminalSpinner";
import { TabLabel } from "../../shared/ui/TabLabel";
import { MonoRailMascot } from "../../features/monos/ui/MonoRailMascot";
import type { TitleTabDrop } from "../../features/workspace/model/paneDrop";
import type { Tab } from "../../features/workspace/model/titleTab";
import { MOD } from "../../platform/tauri/platform";
import { tabCopy, titleTabClosable } from "./titleTabPolicy";

const APP_VIEW_ICONS = {
  search: Search,
  inbox: Inbox,
  notes: StickyNote,
  automations: Zap,
};

type SortableApi = ReturnType<typeof useAnimatedReorder>;

function TabHarnesses({
  harnesses,
  busyHarnesses,
  doneHarnesses,
  dimmed,
}: {
  harnesses: HarnessId[];
  busyHarnesses: HarnessId[];
  doneHarnesses: HarnessId[];
  dimmed: boolean;
}) {
  const shown = harnesses.slice(0, 3);
  const extra = harnesses.length - shown.length;
  const opacity = dimmed ? "opacity-55" : "opacity-100";
  const busy = new Set(busyHarnesses);
  const done = new Set(doneHarnesses);

  return (
    <span className="flex shrink-0 items-center">
      {shown.map((harness, i) => {
        const status = busy.has(harness)
          ? "busy"
          : done.has(harness)
            ? "done"
            : "idle";
        return (
          <span
            key={harness}
            data-harness-status={status}
            className={`grid size-3.5 shrink-0 place-items-center ${
              status === "done" ? "opacity-100" : opacity
            } ${i > 0 ? "-ml-0.5" : ""}`}
          >
            {status === "busy" ? (
              <TerminalSpinner className="inline-block w-3.5 select-none text-center text-[11px] leading-none text-accent" />
            ) : status === "done" ? (
              <CheckCircle
                className="size-3.5 shrink-0 text-teal-400"
                strokeWidth={2}
              />
            ) : (
              <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
            )}
          </span>
        );
      })}
      {extra > 0 ? (
        <span
          className={`pl-0.5 text-[10px] leading-none ${dimmed ? "text-content/50" : "text-content"}`}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

function TitleTabItem({
  tab,
  active,
  closable,
  canDrag,
  sortable,
  onSelect,
  onClose,
  onPinFile,
  onContextMenu,
  itemRef,
}: {
  tab: Tab;
  active: boolean;
  closable: boolean;
  canDrag: boolean;
  sortable: SortableApi;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onPinFile?: (fileId: string) => void;
  onContextMenu: (id: string, event: ReactMouseEvent<HTMLDivElement>) => void;
  itemRef?: (el: HTMLDivElement | null) => void;
}) {
  const { t } = useLocale();
  const { headline, meta, tooltip } = tabCopy(tab, t);
  const fileIcon = tab.files[0];
  const AppViewIcon = tab.appView ? APP_VIEW_ICONS[tab.appView] : null;
  const accessibleTooltip =
    (tab.doneHarnesses?.length ?? 0) > 0
      ? `${tooltip} · ${t("shell.title.response_complete")}`
      : tooltip;

  return (
    <div
      ref={(el) => {
        sortable.setItemRef(tab.id, el);
        itemRef?.(el);
      }}
      className="reorder-item tab-motion group @container relative flex h-full cursor-default touch-none items-center self-stretch min-w-0 w-full"
      data-tauri-drag-region="false"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onContextMenu(tab.id, event);
      }}
      onMouseDownCapture={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button !== 1 || !closable) return;
        event.preventDefault();
        event.stopPropagation();
        onClose(tab.id);
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if ((event.target as HTMLElement | null)?.closest("[data-no-drag]")) {
          return;
        }
        if (canDrag) sortable.onItemPointerDown(tab.id, event);
      }}
    >
      <button
        type="button"
        title={accessibleTooltip}
        aria-label={accessibleTooltip}
        data-tauri-drag-region="false"
        data-title-tab
        data-title-tab-active={active || undefined}
        onClick={() => {
          if (sortable.consumeClick()) return;
          onSelect(tab.id);
        }}
        onDoubleClick={() => {
          if (tab.previewFileId) onPinFile?.(tab.previewFileId);
        }}
        className={`relative flex h-7.5 min-w-0 flex-1 cursor-default items-center gap-1.5 self-center rounded-md px-2 text-left ${
          closable ? "pr-7" : "pr-2.5"
        } ${
          active
            ? "bg-selection text-content"
            : "text-content/50 hover:bg-content/5 hover:text-content"
        }`}
      >
        {AppViewIcon ? (
          <AppViewIcon className="size-3.5 shrink-0" strokeWidth={1.75} />
        ) : tab.mono ? (
          <MonoRailMascot
            name={tab.mono.mascot}
            color={tab.mono.color}
            status={tab.mono.status}
            className="size-4 shrink-0"
          />
        ) : tab.harnesses.length > 0 ? (
          <TabHarnesses
            harnesses={tab.harnesses}
            busyHarnesses={tab.busyHarnesses}
            doneHarnesses={tab.doneHarnesses ?? []}
            dimmed={!active}
          />
        ) : tab.terminal || !fileIcon ? (
          <Terminal
            className={`size-3.5 shrink-0 ${
              active ? "text-content" : "text-content/55"
            }`}
            strokeWidth={1.75}
          />
        ) : (
          <span className={!active ? "opacity-55" : undefined}>
            <FileTypeIcon name={fileIcon} isDir={false} size={14} />
          </span>
        )}
        {/* Keep two-line tabs compact while leaving room for descenders. */}
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="flex min-w-0 items-center gap-1">
            <TabLabel
              className={`leading-tight ${tab.previewFileId ? "italic" : ""} ${
                meta
                  ? "text-[13px] @min-[11rem]:text-[10px] @min-[11rem]:font-medium"
                  : "text-[13px]"
              }`}
            >
              {headline}
            </TabLabel>
            {tab.dirty ? (
              <span
                className="size-1.5 shrink-0 rounded-full bg-content/70"
                title={t("shell.title.unsaved_changes")}
                aria-label={t("shell.title.unsaved_changes")}
              />
            ) : null}
          </span>
          {meta ? (
            <TabLabel className="hidden text-[10px] leading-tight text-content/45 @min-[11rem]:block">
              {meta}
            </TabLabel>
          ) : null}
        </span>
      </button>
      {closable ? (
        <button
          type="button"
          title={t("shell.title.close_tab")}
          aria-label={t("shell.title.close", { headline })}
          data-no-drag
          data-tauri-drag-region="false"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClose(tab.id);
          }}
          className="absolute right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-content/50 opacity-0 hover:bg-content/10 hover:text-content group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="size-3" strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}

function TabStripChevron({
  side,
  onClick,
}: {
  side: "left" | "right";
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label =
    side === "left"
      ? t("shell.title.scroll_tabs_left")
      : t("shell.title.scroll_tabs_right");
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      data-tauri-drag-region="false"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
      className={`absolute top-1/2 z-40 grid size-6.5 -translate-y-1/2 place-items-center rounded-md bg-content/10 backdrop-blur-xl text-content/70 hover:bg-content/15 hover:text-content ${
        side === "left" ? "left-1" : "right-1"
      }`}
    >
      <Icon className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}

export type TitleTabStripProps = {
  displayed: TabMotionEntry<Tab>[];
  tabCount: number;
  activeId: string;
  inset: boolean;
  canDrag: boolean;
  sortable: SortableApi;
  paneToTabDrop: TitleTabDrop | null;
  setTabStripRef: (el: HTMLDivElement | null) => void;
  activeTabRef: { current: HTMLDivElement | null };
  tabOverflow: { left: boolean; right: boolean };
  onScrollTabs: (direction: -1 | 1) => void;
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onPinFile?: (fileId: string) => void;
  onTabContextMenu: (tabId: string, x: number, y: number) => void;
  onNewSession?: () => void;
  tabNodeRef: (id: string) => (node: HTMLElement | null) => void;
  finishMotion: (id: string) => void;
};

/** The scrollable title tab strip, its edge chevrons and the inset new-session
    button. */
export function TitleTabStrip({
  displayed,
  tabCount,
  activeId,
  inset,
  canDrag,
  sortable,
  paneToTabDrop,
  setTabStripRef,
  activeTabRef,
  tabOverflow,
  onScrollTabs,
  onWheel,
  onSelect,
  onClose,
  onPinFile,
  onTabContextMenu,
  onNewSession,
  tabNodeRef,
  finishMotion,
}: TitleTabStripProps) {
  const { t } = useLocale();

  return (
    <div
      className="relative h-full min-w-0 flex-1 overflow-hidden"
      onWheel={onWheel}
    >
      {tabOverflow.left ? (
        <TabStripChevron side="left" onClick={() => onScrollTabs(-1)} />
      ) : null}
      {tabOverflow.right ? (
        <TabStripChevron side="right" onClick={() => onScrollTabs(1)} />
      ) : null}
      <div
        ref={setTabStripRef}
        data-title-tab-strip
        className="scrollbar-none flex h-full min-w-0 cursor-default items-center gap-0.5 overflow-x-auto overflow-y-hidden overscroll-none pl-1.5 pr-2.5"
      >
        {displayed.map((entry) => {
          const tab = entry.item;
          const shell = (
            <div
              ref={entry.closing ? undefined : tabNodeRef(tab.id)}
              className={
                entry.closing || entry.opening
                  ? "relative flex h-full w-full min-w-0 overflow-hidden items-center"
                  : "relative flex h-full w-56 min-w-36 shrink cursor-default items-center"
              }
              data-title-tab-id={entry.closing ? undefined : tab.id}
              data-tab-slot-id={entry.closing ? undefined : tab.id}
              data-tauri-drag-region="false"
            >
              {!entry.closing && paneToTabDrop?.targetTabId === tab.id ? (
                <span
                  data-pane-tab-drop-hint
                  className={`pointer-events-none absolute inset-y-1 z-50 w-0.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)] ${
                    paneToTabDrop.position === "before" ? "left-0" : "right-0"
                  }`}
                />
              ) : null}
              <TitleTabItem
                tab={tab}
                active={!entry.closing && tab.id === activeId}
                closable={!entry.closing && titleTabClosable(tab, tabCount)}
                canDrag={!entry.closing && canDrag}
                sortable={sortable}
                onSelect={onSelect}
                onClose={onClose}
                onPinFile={onPinFile}
                onContextMenu={(tabId, event) =>
                  onTabContextMenu(tabId, event.clientX, event.clientY)
                }
                itemRef={
                  !entry.closing && tab.id === activeId
                    ? (el) => {
                        activeTabRef.current = el;
                      }
                    : undefined
                }
              />
            </div>
          );
          if (entry.closing || entry.opening) {
            return (
              <TabWidthMotion
                key={tab.id}
                phase={entry.closing ? "closing" : "opening"}
                width={entry.width}
                onFinish={() => finishMotion(tab.id)}
              >
                {shell}
              </TabWidthMotion>
            );
          }
          return (
            <div key={tab.id} className="contents">
              {shell}
            </div>
          );
        })}
        {inset && onNewSession ? (
          // Sized and plated like an inactive tab beside it. Classic
          // keeps the + at the title bar's right edge instead.
          <button
            type="button"
            title={t("shell.titlebar.new_session_keys", { keys: `${MOD}T` })}
            aria-label={t("shell.titlebar.new_session_keys", {
              keys: `${MOD}T`,
            })}
            data-tauri-drag-region="false"
            onClick={onNewSession}
            className="ml-0.5 grid size-7.5 shrink-0 cursor-default place-items-center rounded-md bg-content/4 text-content/50 opacity-65 hover:bg-content/7 hover:text-content hover:opacity-100 focus-visible:opacity-100"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
