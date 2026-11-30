import {
  Inbox,
  Search,
  StickyNote,
  Terminal,
  X,
  Zap,
} from "../../shared/ui/icons";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useLocale } from "../../shared/lib/locale";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { FileTypeIcon } from "../../features/files/ui/FileTypeIcon";
import { TabLabel } from "../../shared/ui/TabLabel";
import { MonoRailMascot } from "../../features/monos/ui/MonoRailMascot";
import type { Tab } from "../../features/workspace/model/titleTab";
import { tabCopy } from "./titleTabPolicy";
import { TitleTabHarnesses } from "./TitleTabHarnesses";

export type SortableApi = ReturnType<typeof useAnimatedReorder>;

const APP_VIEW_ICONS = {
  search: Search,
  inbox: Inbox,
  notes: StickyNote,
  automations: Zap,
};

/** One tab: icon, headline/meta, dirty dot, drag handlers and close button. */
export function TitleTabItem({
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
          <TitleTabHarnesses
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
