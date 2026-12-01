import { useLayoutEffect, useRef } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { useAnimatedReorder } from "../../../shared/hooks/useAnimatedReorder";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { GripVertical } from "../../../shared/ui/icons";
import { TabWidthMotion } from "../../../shared/ui/TabWidthMotion";
import { useTabCloseMotion } from "../hooks/useTabCloseMotion";
import { SurfaceTabItem } from "./SurfaceTabsItem";
import { surfaceTabPresentation } from "./SurfaceTabsPresentation";
import type { SurfaceTabsListProps } from "./SurfaceTabsTypes";

export function SurfaceTabsList({
  files,
  activeFileId,
  dirtyFileIds,
  fileErrorCounts,
  onSelectFile,
  onCloseFile,
  onPinFile,
  onReorder,
  onPaneDragStart,
  label,
  onContextMenu,
}: SurfaceTabsListProps) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeTabRef = useRef<HTMLDivElement | null>(null);
  const fileIds = files.map((file) => file.id);
  const sortable = useAnimatedReorder(fileIds, onReorder);
  const { displayed, setTabNode, finishMotion } = useTabCloseMotion(files);

  useLayoutEffect(() => {
    if (sortable.draggingId) return;
    activeTabRef.current?.scrollIntoView({
      inline: "nearest",
      block: "nearest",
    });
  }, [activeFileId, sortable.draggingId]);

  return (
    <div
      ref={lockOverscroll}
      role="tablist"
      aria-label={label ?? t("menu.tab.list_label")}
      className="scrollbar-none flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto overscroll-none pl-1.5 pr-2.5"
    >
      {onPaneDragStart ? (
        <div
          role="button"
          title={t("menu.tab.drag_reorder")}
          aria-label={t("menu.tab.drag_reorder")}
          tabIndex={-1}
          className="grid h-7.5 w-5 shrink-0 cursor-grab place-items-center rounded-md text-content/35 hover:bg-content/5 hover:text-content/70 active:cursor-grabbing touch-none"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            onPaneDragStart(event);
          }}
        >
          <GripVertical aria-hidden className="size-3.5" strokeWidth={1.75} />
        </div>
      ) : null}
      {displayed.map((entry) => {
        const file = entry.item;
        const closing = entry.closing;
        const opening = entry.opening;
        const active = !closing && file.id === activeFileId;
        const dirty = dirtyFileIds.has(file.id);
        const errors = fileErrorCounts.get(file.id) ?? 0;
        const tab = (
          <SurfaceTabItem
            file={file}
            active={active}
            dirty={dirty}
            errors={errors}
            closing={closing}
            opening={opening}
            presentation={surfaceTabPresentation(file, t)}
            tabRef={(el) => {
              if (closing) return;
              setTabNode(file.id, el);
              sortable.setItemRef(file.id, el);
              if (el && file.id === activeFileId) activeTabRef.current = el;
            }}
            onActivate={() => {
              if (sortable.consumeClick()) return;
              onSelectFile(file.id);
            }}
            onSelect={() => onSelectFile(file.id)}
            onPointerDrag={(event) => {
              onSelectFile(file.id);
              sortable.onItemPointerDown(file.id, event);
            }}
            onContextMenu={(x, y) => onContextMenu(file.id, x, y)}
            onClose={() => onCloseFile(file.id)}
            onPin={onPinFile ? () => onPinFile(file.id) : undefined}
          />
        );
        return closing || opening ? (
          <TabWidthMotion
            key={file.id}
            phase={closing ? "closing" : "opening"}
            width={entry.width}
            onFinish={() => finishMotion(file.id)}
          >
            {tab}
          </TabWidthMotion>
        ) : (
          <div key={file.id} className="contents">
            {tab}
          </div>
        );
      })}
      {onPaneDragStart ? (
        <div
          className="min-w-4 flex-1 cursor-grab active:cursor-grabbing"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            onPaneDragStart(event);
          }}
        />
      ) : null}
    </div>
  );
}
